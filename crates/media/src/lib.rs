use ebur128::{EbuR128, Mode};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

const MAX_SOURCE: u64 = 256 * 1024 * 1024;
const MAX_SAMPLES: usize = 64 * 1024 * 1024;
type Outcome<T> = Result<T, String>;
#[derive(Clone, Debug)]
pub struct Audio {
    pub rate: u32,
    pub channels: u16,
    pub samples: Vec<f32>,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LoopFrames {
    pub start_frame: u64,
    pub end_frame: u64,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ChannelMixMode {
    Average,
    Left,
    Right,
    DualMono,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Codec {
    Pcm,
    Opus,
}
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BuildRequest {
    pub source: String,
    pub output_dir: String,
    pub codec: Codec,
    pub bitrate_kbps: Option<u16>,
    pub loop_frames: Option<LoopFrames>,
    pub trim_frames: Option<LoopFrames>,
    pub license_ref: String,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub sample_rate_hz: u32,
    pub channels: u16,
    pub frames: u64,
    pub duration_sec: f64,
    pub pcm_bytes: u64,
    pub sample_peak: f64,
    pub rms: f64,
    pub dc_offset: f64,
    pub true_peak_measured: bool,
    pub true_peak_linear: f64,
    pub true_peak_dbtp: Option<f64>,
    pub integrated_lufs: Option<f64>,
    pub loudness_range_lu: Option<f64>,
    pub first_frame: Vec<f32>,
    pub last_frame: Vec<f32>,
}
pub fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
pub fn read_bounded(path: &Path, max: u64) -> Outcome<Vec<u8>> {
    let f = File::open(path).map_err(|_| "READ_FAILED")?;
    let meta = f.metadata().map_err(|_| "READ_FAILED")?;
    if !meta.is_file() {
        return Err("NOT_FILE".into());
    }
    if meta.len() > max {
        return Err("INPUT_TOO_LARGE".into());
    }
    let mut bytes = Vec::with_capacity(meta.len().min(max) as usize);
    f.take(max + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "READ_FAILED")?;
    if bytes.len() as u64 > max {
        return Err("INPUT_TOO_LARGE".into());
    }
    Ok(bytes)
}
pub fn project_path(root: &Path, relative: &str, create_directory: bool) -> Outcome<PathBuf> {
    if relative.is_empty()
        || relative.contains(['\\', ':', '%', '?', '#'])
        || relative.chars().any(char::is_control)
    {
        return Err("INVALID_PATH".into());
    }
    let p = Path::new(relative);
    if p.is_absolute()
        || relative
            .split('/')
            .any(|s| s.is_empty() || s == "." || s == "..")
        || p.components().any(|c| !matches!(c, Component::Normal(_)))
    {
        return Err("INVALID_PATH".into());
    }
    let root = root.canonicalize().map_err(|_| "INVALID_ROOT")?;
    let mut path = root.clone();
    for c in p.components() {
        path.push(c);
        match fs::symlink_metadata(&path) {
            Ok(m) if m.file_type().is_symlink() => return Err("SYMLINK_REJECTED".into()),
            Ok(_) => (),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && create_directory => {
                fs::create_dir(&path).map_err(|_| "CREATE_FAILED")?;
            }
            Err(_) => return Err("READ_FAILED".into()),
        }
    }
    if !path
        .canonicalize()
        .map_err(|_| "INVALID_PATH")?
        .starts_with(root)
    {
        return Err("INVALID_PATH".into());
    }
    Ok(path)
}
fn validate_meta(rate: u32, channels: u16, samples: u64) -> Outcome<()> {
    if !(8000..=96000).contains(&rate)
        || !(1..=2).contains(&channels)
        || samples == 0
        || samples > MAX_SAMPLES as u64
        || !samples.is_multiple_of(channels as u64)
        || samples / channels as u64 > rate as u64 * 600
    {
        return Err("UNSUPPORTED_OR_OVERSIZE_AUDIO".into());
    }
    Ok(())
}
pub fn decode_lossless(bytes: &[u8]) -> Outcome<Audio> {
    let cursor = std::io::Cursor::new(bytes);
    let (rate, channels, samples) = if bytes.starts_with(b"RIFF") {
        let mut reader = hound::WavReader::new(cursor).map_err(|_| "INVALID_WAV")?;
        let spec = reader.spec();
        validate_meta(spec.sample_rate, spec.channels, reader.len() as u64)?;
        let samples =
            if spec.sample_format == hound::SampleFormat::Float && spec.bits_per_sample == 32 {
                reader
                    .samples::<f32>()
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|_| "DECODE_FAILED")?
            } else if spec.sample_format == hound::SampleFormat::Int
                && [8, 16, 24, 32].contains(&spec.bits_per_sample)
            {
                let divisor = 2f64.powi(spec.bits_per_sample as i32 - 1);
                reader
                    .samples::<i32>()
                    .map(|s| s.map(|v| (v as f64 / divisor) as f32))
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|_| "DECODE_FAILED")?
            } else {
                return Err("UNSUPPORTED_WAV_FORMAT".into());
            };
        (spec.sample_rate, spec.channels, samples)
    } else if bytes.starts_with(b"fLaC") {
        let mut reader = claxon::FlacReader::new(cursor).map_err(|_| "INVALID_FLAC")?;
        let info = reader.streaminfo();
        if !(8000..=96000).contains(&info.sample_rate) || !(1..=2).contains(&info.channels) {
            return Err("UNSUPPORTED_OR_OVERSIZE_AUDIO".into());
        }
        if !(4..=32).contains(&info.bits_per_sample) {
            return Err("UNSUPPORTED_FLAC_FORMAT".into());
        }
        let channels = info.channels as u16;
        let declared_limit = if let Some(frames) = info.samples {
            let total = frames
                .checked_mul(channels as u64)
                .ok_or("INPUT_TOO_LARGE")?;
            validate_meta(info.sample_rate, channels, total)?;
            Some(total)
        } else {
            None
        };
        let hard_limit = declared_limit.unwrap_or(MAX_SAMPLES as u64);
        // Bound pre-allocation by compressed input size to prevent tiny crafted FLAC headers from allocating 256 MiB.
        let initial_cap = bytes
            .len()
            .saturating_mul(8)
            .min(hard_limit as usize)
            .min(MAX_SAMPLES);
        let divisor = 2f64.powi(info.bits_per_sample as i32 - 1);
        let mut samples = Vec::with_capacity(initial_cap);
        for sample in reader.samples() {
            if samples.len() as u64 >= hard_limit {
                return Err(if declared_limit.is_some() {
                    "FRAME_COUNT_MISMATCH"
                } else {
                    "UNSUPPORTED_OR_OVERSIZE_AUDIO"
                }
                .into());
            }
            samples.push((sample.map_err(|_| "DECODE_FAILED")? as f64 / divisor) as f32);
        }
        if let Some(expected) = declared_limit {
            if samples.len() as u64 != expected {
                return Err("FRAME_COUNT_MISMATCH".into());
            }
        }
        (info.sample_rate, channels, samples)
    } else {
        return Err("LOSSLESS_WAV_FLAC_REQUIRED".into());
    };
    validate_meta(rate, channels, samples.len() as u64)?;
    if samples.iter().any(|s| !s.is_finite()) {
        return Err("NON_FINITE_PCM".into());
    }
    Ok(Audio {
        rate,
        channels,
        samples,
    })
}
pub fn probe(audio: &Audio) -> Probe {
    let channels = audio.channels as usize;
    let n = audio.samples.len();
    if channels == 0 || audio.rate == 0 || n < channels {
        return Probe {
            sample_rate_hz: audio.rate,
            channels: audio.channels,
            frames: 0,
            duration_sec: 0.0,
            pcm_bytes: 0,
            sample_peak: 0.0,
            rms: 0.0,
            dc_offset: 0.0,
            true_peak_measured: false,
            true_peak_linear: 0.0,
            true_peak_dbtp: None,
            integrated_lufs: None,
            loudness_range_lu: None,
            first_frame: Vec::new(),
            last_frame: Vec::new(),
        };
    }
    let mut peak = 0f64;
    let mut square = 0f64;
    let mut sum = 0f64;
    for &s in &audio.samples {
        let v = s as f64;
        peak = peak.max(v.abs());
        square += v * v;
        sum += v;
    }
    let frames = (n / channels) as u64;
    let aligned_n = (frames as usize) * channels;
    let (true_peak, integrated_lufs, loudness_range_lu) =
        measure_ebu_r128(audio.channels, audio.rate, &audio.samples[..aligned_n]);
    let true_peak_linear = true_peak.unwrap_or(peak).max(peak);
    let true_peak_dbtp =
        if true_peak.is_some() && true_peak_linear > 0.0 && true_peak_linear.is_finite() {
            Some(20.0 * true_peak_linear.log10())
        } else {
            None
        };
    Probe {
        sample_rate_hz: audio.rate,
        channels: audio.channels,
        frames,
        duration_sec: frames as f64 / audio.rate as f64,
        pcm_bytes: n as u64 * 4,
        sample_peak: peak,
        rms: (square / n as f64).sqrt(),
        dc_offset: sum / n as f64,
        true_peak_measured: true_peak.is_some(),
        true_peak_linear,
        true_peak_dbtp,
        integrated_lufs,
        loudness_range_lu,
        first_frame: audio.samples[..channels].to_vec(),
        last_frame: audio.samples[aligned_n - channels..aligned_n].to_vec(),
    }
}
fn measure_ebu_r128(
    channels: u16,
    rate: u32,
    samples: &[f32],
) -> (Option<f64>, Option<f64>, Option<f64>) {
    let Ok(mut state) = EbuR128::new(channels as u32, rate, Mode::I | Mode::LRA | Mode::TRUE_PEAK)
    else {
        return (None, None, None);
    };
    if state.add_frames_f32(samples).is_err() {
        return (None, None, None);
    }
    let true_peak = (0..u32::from(channels)).try_fold(0.0_f64, |peak, ch| {
        state
            .true_peak(ch)
            .ok()
            .filter(|v| v.is_finite())
            .map(|v| peak.max(v))
    });
    let integrated = state.loudness_global().ok().filter(|v| v.is_finite());
    let lra = if integrated.is_some() {
        state.loudness_range().ok().filter(|v| v.is_finite())
    } else {
        None
    };
    (true_peak, integrated, lra)
}
pub fn convert_channels(
    audio: &Audio,
    target_channels: u16,
    mode: ChannelMixMode,
) -> Outcome<Audio> {
    if !(1..=2).contains(&target_channels) {
        return Err("UNSUPPORTED_CHANNELS".into());
    }
    let src_ch = audio.channels as usize;
    if !(1..=2).contains(&src_ch) || !audio.samples.len().is_multiple_of(src_ch) {
        return Err("INVALID_AUDIO_CHANNELS".into());
    }
    if audio.channels == target_channels {
        return Ok(audio.clone());
    }
    let frames = audio.samples.len() / src_ch;
    let samples = match (audio.channels, target_channels) {
        (2, 1) => {
            let mut out = Vec::with_capacity(frames);
            for frame in 0..frames {
                let l = audio.samples[frame * 2];
                let r = audio.samples[frame * 2 + 1];
                let sample = match mode {
                    ChannelMixMode::Left => l,
                    ChannelMixMode::Right => r,
                    ChannelMixMode::Average | ChannelMixMode::DualMono => {
                        ((f64::from(l) + f64::from(r)) * 0.5) as f32
                    }
                };
                out.push(sample);
            }
            out
        }
        (1, 2) => {
            let mut out = Vec::with_capacity(frames * 2);
            for &m in &audio.samples {
                out.push(m);
                out.push(m);
            }
            out
        }
        _ => return Err("UNSUPPORTED_CHANNELS".into()),
    };
    validate_meta(audio.rate, target_channels, samples.len() as u64)?;
    Ok(Audio {
        rate: audio.rate,
        channels: target_channels,
        samples,
    })
}

pub fn encode_wav_bytes(audio: &Audio) -> Outcome<Vec<u8>> {
    let mut buffer = Vec::new();
    let spec = hound::WavSpec {
        channels: audio.channels,
        sample_rate: audio.rate,
        bits_per_sample: 32,
        sample_format: hound::SampleFormat::Float,
    };
    {
        let mut writer = hound::WavWriter::new(std::io::Cursor::new(&mut buffer), spec)
            .map_err(|_| "WRITE_FAILED")?;
        for &s in &audio.samples {
            writer.write_sample(s).map_err(|_| "WRITE_FAILED")?;
        }
        writer.finalize().map_err(|_| "WRITE_FAILED")?;
    }
    Ok(buffer)
}

pub fn write_wav(path: &Path, audio: &Audio) -> Outcome<()> {
    let file = File::options()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|_| "OUTPUT_EXISTS_OR_UNWRITABLE")?;
    let spec = hound::WavSpec {
        channels: audio.channels,
        sample_rate: audio.rate,
        bits_per_sample: 32,
        sample_format: hound::SampleFormat::Float,
    };
    let mut writer = hound::WavWriter::new(file, spec).map_err(|_| "WRITE_FAILED")?;
    for &s in &audio.samples {
        writer.write_sample(s).map_err(|_| "WRITE_FAILED")?;
    }
    writer.finalize().map_err(|_| "WRITE_FAILED".into())
}
static NEXT_JOB: AtomicU64 = AtomicU64::new(0);
struct Staging(PathBuf);
impl Drop for Staging {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn read_stderr_snippet(log: &Path) -> Option<String> {
    let bytes = read_bounded(log, 65536).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    let cleaned: String = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" | ");
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned.chars().take(512).collect())
    }
}
fn tool(
    root: &Path,
    name: &str,
    args: &[&std::ffi::OsStr],
    dir: &Path,
    cancel: Option<&std::sync::atomic::AtomicBool>,
) -> Outcome<()> {
    let executable = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    let path = project_path(root, &format!(".tools/media/bin/{executable}"), false)?;
    let log = dir.join(format!("{name}.log"));
    let stderr = File::create(&log).map_err(|_| "WRITE_FAILED")?;
    let mut child = Command::new(path)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(stderr)
        .spawn()
        .map_err(|_| "MEDIA_TOOL_START_FAILED")?;
    let started = Instant::now();
    loop {
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("CANCELLED".into());
        }
        match child.try_wait().map_err(|_| "MEDIA_TOOL_WAIT_FAILED")? {
            Some(status) => {
                return if status.success() {
                    Ok(())
                } else if let Some(detail) = read_stderr_snippet(&log) {
                    Err(format!("{name}:MEDIA_TOOL_FAILED: {detail}"))
                } else {
                    Err(format!("{name}:MEDIA_TOOL_FAILED"))
                }
            }
            None if started.elapsed() > Duration::from_secs(120) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("MEDIA_TOOL_TIMEOUT".into());
            }
            None => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}
pub fn build(root: &Path, request: BuildRequest) -> Outcome<serde_json::Value> {
    build_with_toolchain(root, root, request, None)
}
/// Toolchain is an explicit trusted host capability, separate from project paths.
pub fn build_with_toolchain(
    root: &Path,
    tool_root: &Path,
    request: BuildRequest,
    cancel: Option<&std::sync::atomic::AtomicBool>,
) -> Outcome<serde_json::Value> {
    if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
        return Err("CANCELLED".into());
    }
    if request.license_ref.is_empty()
        || request.license_ref.len() > 256
        || !request
            .license_ref
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | ':'))
    {
        return Err("LICENSE_REF_REQUIRED".into());
    }
    if matches!(request.codec, Codec::Opus)
        && (!matches!(request.bitrate_kbps, Some(32..=320)) || request.loop_frames.is_some())
    {
        return Err("OPUS_BITRATE_REQUIRED_OR_LOOP_REQUIRES_PCM".into());
    }
    if matches!(request.codec, Codec::Pcm) && request.bitrate_kbps.is_some() {
        return Err("PCM_HAS_NO_BITRATE".into());
    }
    let source_path = project_path(root, &request.source, false)?;
    let source_bytes = read_bounded(&source_path, MAX_SOURCE)?;
    let source_hash = sha256(&source_bytes);
    let mut audio = decode_lossless(&source_bytes)?;
    let input = probe(&audio);
    if let Some(trim) = &request.trim_frames {
        if trim.start_frame >= trim.end_frame || trim.end_frame > input.frames {
            return Err("INVALID_TRIM".into());
        }
        let channels = audio.channels as usize;
        audio.samples = audio.samples
            [trim.start_frame as usize * channels..trim.end_frame as usize * channels]
            .to_vec();
    }
    let before = probe(&audio);
    if before.sample_peak > 1.0 {
        return Err("SOURCE_EXCEEDS_DIGITAL_FULL_SCALE".into());
    }
    if let Some(l) = &request.loop_frames {
        if l.start_frame >= l.end_frame || l.end_frame > before.frames {
            return Err("INVALID_LOOP".into());
        }
    }
    let output = project_path(root, &request.output_dir, true)?;
    let stage = Staging(output.join(format!(
        ".stage-{}-{}",
        std::process::id(),
        NEXT_JOB.fetch_add(1, Ordering::Relaxed)
    )));
    fs::create_dir(&stage.0).map_err(|_| "STAGING_CREATE_FAILED")?;
    let wav = stage.0.join("source.wav");
    write_wav(&wav, &audio)?;
    let (target, decoded_ref, mime, encoder) = match request.codec {
        Codec::Pcm => (
            wav.clone(),
            None,
            "audio/wav",
            serde_json::json!({"name":"hound","version":"3.5.1","format":"float32 PCM","reason":"lossless or sensitive short loop exception"}),
        ),
        Codec::Opus => {
            let target = stage.0.join("target.opus");
            let requested_bitrate = request.bitrate_kbps.unwrap();
            // libopus enforces a 256 kbps ceiling for mono streams; cap explicitly and record both values.
            let effective_bitrate = if audio.channels == 1 {
                requested_bitrate.min(256)
            } else {
                requested_bitrate
            };
            let bitrate = effective_bitrate.to_string();
            let serial = u32::from_str_radix(&source_hash[..8], 16)
                .map_err(|_| "HASH_FAILED")?
                .to_string();
            tool(
                tool_root,
                "opusenc",
                &[
                    "--quiet".as_ref(),
                    "--vbr".as_ref(),
                    "--comp".as_ref(),
                    "10".as_ref(),
                    "--discard-comments".as_ref(),
                    "--discard-pictures".as_ref(),
                    "--serial".as_ref(),
                    serial.as_ref(),
                    "--bitrate".as_ref(),
                    bitrate.as_ref(),
                    wav.as_os_str(),
                    target.as_os_str(),
                ],
                &stage.0,
                cancel,
            )?;
            let decoded = stage.0.join("reference.wav");
            let rate = audio.rate.to_string();
            tool(
                tool_root,
                "opusdec",
                &[
                    "--quiet".as_ref(),
                    "--float".as_ref(),
                    "--rate".as_ref(),
                    rate.as_ref(),
                    target.as_os_str(),
                    decoded.as_os_str(),
                ],
                &stage.0,
                cancel,
            )?;
            let reference = decode_lossless(&read_bounded(&decoded, MAX_SOURCE)?)?;
            let receipt = project_path(tool_root, ".tools/media/receipt.json", false)?;
            let versions: serde_json::Value =
                serde_json::from_slice(&read_bounded(&receipt, 65536)?)
                    .map_err(|_| "INVALID_TOOL_RECEIPT")?;
            (
                target,
                Some(reference),
                "audio/ogg; codecs=opus",
                serde_json::json!({"toolchain":versions,"vbr":true,"bitrateKbps":requested_bitrate,"effectiveBitrateKbps":effective_bitrate,"complexity":10,"serial":serial,"discardComments":true}),
            )
        }
    };
    let after = match &decoded_ref {
        Some(reference) => probe(reference),
        None => probe(&audio),
    };
    let frame_tolerance = match request.codec {
        Codec::Pcm => 0,
        // Opus encodes at 48 kHz internally; round-trip resampling at e.g. 44.1 kHz or 96 kHz can differ by up to ceil(rate/48000)+1 frames.
        Codec::Opus => before.sample_rate_hz.div_ceil(48000) as u64 + 1,
    };
    if before.frames.abs_diff(after.frames) > frame_tolerance
        || before.channels != after.channels
        || before.sample_rate_hz != after.sample_rate_hz
    {
        return Err("REFERENCE_METADATA_MISMATCH".into());
    }
    let target_bytes = read_bounded(&target, MAX_SOURCE)?;
    let target_hash = sha256(&target_bytes);
    let file_name = format!(
        "{}.{}",
        target_hash,
        if mime == "audio/wav" { "wav" } else { "opus" }
    );
    let level_delta_db = if before.rms > 0.0 && after.rms > 0.0 {
        Some(20.0 * (after.rms / before.rms).log10())
    } else {
        None
    };
    let loop_boundary = request.loop_frames.as_ref().map(|l| {
        let c = audio.channels as usize;
        let start = l.start_frame as usize * c;
        let end = (l.end_frame as usize - 1) * c;
        (0..c)
            .map(|i| (audio.samples[start + i] - audio.samples[end + i]).abs())
            .collect::<Vec<_>>()
    });
    let report = serde_json::json!({
        "schemaVersion": 1,
        "sourceHash": source_hash,
        "targetHash": target_hash,
        "source": request.source,
        "target": format!("{}/{}", request.output_dir, file_name),
        "targetBytes": target_bytes.len(),
        "mime": mime,
        "licenseRef": request.license_ref,
        "codec": request.codec,
        "encoder": encoder,
        "inputPcm": input,
        "trimFrames": request.trim_frames,
        "sourcePcm": before,
        "referencePcm": after,
        "loopFrames": request.loop_frames,
        "loopBoundaryAbsoluteDelta": loop_boundary,
        "levelDeltaDb": level_delta_db,
        "qc": {
            "finitePcm": true,
            "metadataMatch": true,
            "targetSamplePeakBelowFullScale": after.sample_peak <= 1.0,
            "targetTruePeakBelowFullScale": after.true_peak_measured.then_some(after.true_peak_linear <= 1.0),
            "truePeakDbtp": after.true_peak_dbtp,
            "truePeakLinear": after.true_peak_linear,
            "integratedLufs": after.integrated_lufs,
            "loudnessRangeLu": after.loudness_range_lu,
            "truePeak": {
                "measured": after.true_peak_measured,
                "sourceMeasured": before.true_peak_measured,
                "standard": "ITU-R BS.1770 via ebur128",
                "sourceDbtp": before.true_peak_dbtp,
                "targetDbtp": after.true_peak_dbtp,
                "targetLinear": after.true_peak_linear
            },
            "bandwidth": "PENDING browser/spectral review",
            "humanListening": "PENDING",
            "reviewer": null
        }
    });
    let final_path = output.join(&file_name);
    if final_path.exists() {
        if read_bounded(&final_path, MAX_SOURCE)? != target_bytes {
            return Err("TARGET_COLLISION".into());
        }
    } else {
        // FlushFileBuffers requires a handle with write access on Windows.
        File::options()
            .write(true)
            .open(&target)
            .map_err(|_| "WRITE_FAILED")?
            .sync_all()
            .map_err(|_| "WRITE_FAILED")?;
        fs::hard_link(&target, &final_path).map_err(|_| "ATOMIC_PUBLISH_FAILED")?;
    }
    // One immutable media file; report is returned to the caller, who chooses its report path.
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_between_stereo_and_mono_losslessly() {
        let stereo = Audio {
            rate: 48000,
            channels: 2,
            samples: vec![0.8, 0.2, -0.6, 0.2, 1.0, -1.0],
        };
        let avg = convert_channels(&stereo, 1, ChannelMixMode::Average).unwrap();
        assert_eq!(avg.channels, 1);
        assert_eq!(avg.samples.len(), 3);
        assert!((avg.samples[0] - 0.5).abs() < 1e-6);
        assert!((avg.samples[1] - -0.2).abs() < 1e-6);
        assert!((avg.samples[2] - 0.0).abs() < 1e-6);

        let left = convert_channels(&stereo, 1, ChannelMixMode::Left).unwrap();
        assert_eq!(left.samples, vec![0.8, -0.6, 1.0]);
        let right = convert_channels(&stereo, 1, ChannelMixMode::Right).unwrap();
        assert_eq!(right.samples, vec![0.2, 0.2, -1.0]);

        let back = convert_channels(&avg, 2, ChannelMixMode::DualMono).unwrap();
        assert_eq!(back.channels, 2);
        assert_eq!(back.samples.len(), 6);
        assert!((back.samples[0] - 0.5).abs() < 1e-6);
        assert!((back.samples[1] - 0.5).abs() < 1e-6);

        let wav = encode_wav_bytes(&avg).unwrap();
        let decoded = decode_lossless(&wav).unwrap();
        assert_eq!(decoded.channels, 1);
        assert_eq!(decoded.rate, 48000);
        assert_eq!(decoded.samples.len(), 3);
        assert!((decoded.samples[0] - 0.5).abs() < 1e-6);
    }
}
