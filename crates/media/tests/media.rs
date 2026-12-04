use audivren_media::{
    build, decode_lossless, probe, project_path, sha256, Audio, BuildRequest, Codec, LoopFrames,
};
use std::path::{Path, PathBuf};
struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        let p = std::env::temp_dir().join(format!(
            "audivren-media-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&p).unwrap();
        Self(p)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn request() -> BuildRequest {
    BuildRequest {
        source: "source.wav".into(),
        output_dir: "out".into(),
        codec: Codec::Pcm,
        bitrate_kbps: None,
        loop_frames: Some(LoopFrames {
            start_frame: 0,
            end_frame: 4800,
        }),
        trim_frames: None,
        license_ref: "internal-synthetic".into(),
    }
}
#[test]
fn real_lossless_metadata_hash_and_pcm_loop_roundtrip() {
    let bytes = include_bytes!("../../../tests/audio-golden/loop.wav");
    let audio = decode_lossless(bytes).unwrap();
    let p = probe(&audio);
    assert_eq!(p.frames, 4800);
    assert_eq!(p.channels, 1);
    assert_eq!(p.sample_rate_hz, 48000);
    assert_eq!(
        sha256(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    let root = Temp::new();
    std::fs::write(root.0.join("source.wav"), bytes).unwrap();
    let report = build(&root.0, request()).unwrap();
    let target = project_path(&root.0, report["target"].as_str().unwrap(), false).unwrap();
    let decoded = decode_lossless(&std::fs::read(target).unwrap()).unwrap();
    assert_eq!(audio.samples, decoded.samples);
    let second = build(&root.0, request()).unwrap();
    assert_eq!(report, second);
    assert_eq!(std::fs::read_dir(root.0.join("out")).unwrap().count(), 1);
}
#[test]
fn explicit_trim_is_in_source_frames_and_loop_is_relative_to_trimmed_audio() {
    let bytes = include_bytes!("../../../tests/audio-golden/loop.wav");
    let audio = decode_lossless(bytes).unwrap();
    let root = Temp::new();
    std::fs::write(root.0.join("source.wav"), bytes).unwrap();
    let mut req = request();
    req.trim_frames = Some(LoopFrames {
        start_frame: 480,
        end_frame: 1440,
    });
    req.loop_frames = Some(LoopFrames {
        start_frame: 0,
        end_frame: 960,
    });
    let report = build(&root.0, req).unwrap();
    assert_eq!(report["inputPcm"]["frames"], 4800);
    assert_eq!(report["sourcePcm"]["frames"], 960);
    let target = project_path(&root.0, report["target"].as_str().unwrap(), false).unwrap();
    let decoded = decode_lossless(&std::fs::read(target).unwrap()).unwrap();
    assert_eq!(decoded.samples, audio.samples[480..1440]);
    for (start_frame, end_frame) in [(0, 4801), (100, 100), (200, 100)] {
        let mut bad = request();
        bad.trim_frames = Some(LoopFrames {
            start_frame,
            end_frame,
        });
        assert_eq!(build(&root.0, bad).unwrap_err(), "INVALID_TRIM");
    }
}
#[test]
fn rejects_lossy_malformed_nonfinite_oversize_metadata_and_invalid_options() {
    assert_eq!(
        decode_lossless(b"OggSbad").unwrap_err(),
        "LOSSLESS_WAV_FLAC_REQUIRED"
    );
    assert!(decode_lossless(b"RIFFbad").is_err());
    assert!(decode_lossless(b"fLaCbad").is_err());
    let mut oversized = include_bytes!("../../../tests/audio-golden/loop.wav").to_vec();
    oversized[40..44].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(decode_lossless(&oversized).is_err());
    let root = Temp::new();
    let mut audio = Audio {
        rate: 48000,
        channels: 1,
        samples: vec![0.0, f32::NAN],
    };
    audivren_media::write_wav(&root.0.join("bad.wav"), &audio).unwrap();
    assert_eq!(
        decode_lossless(&std::fs::read(root.0.join("bad.wav")).unwrap()).unwrap_err(),
        "NON_FINITE_PCM"
    );
    audio.samples = vec![0.0, 0.5];
    audivren_media::write_wav(&root.0.join("source.wav"), &audio).unwrap();
    assert_eq!(build(&root.0, request()).unwrap_err(), "INVALID_LOOP");
    let mut bad = request();
    bad.codec = Codec::Opus;
    bad.bitrate_kbps = Some(128);
    assert_eq!(
        build(&root.0, bad).unwrap_err(),
        "OPUS_BITRATE_REQUIRED_OR_LOOP_REQUIRES_PCM"
    );
    let mut bad = request();
    bad.license_ref = String::new();
    assert_eq!(build(&root.0, bad).unwrap_err(), "LICENSE_REF_REQUIRED");
    assert!(serde_json::from_str::<BuildRequest>(
        r#"{"source":"a","outputDir":"b","codec":"pcm","licenseRef":"cc0","command":"sh"}"#
    )
    .is_err());
}
#[test]
fn paths_are_project_confined_and_existing_outputs_are_not_overwritten() {
    let root = Temp::new();
    for p in [
        "../secret",
        "/etc/passwd",
        "a/../../b",
        "a%2f..",
        "a\\b",
        "",
        "a//b",
        "a?x",
    ] {
        assert!(project_path(&root.0, p, true).is_err(), "{p}");
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(Path::new("/tmp"), root.0.join("outside")).unwrap();
        assert_eq!(
            project_path(&root.0, "outside/a", true).unwrap_err(),
            "SYMLINK_REJECTED"
        );
    }
    let p = root.0.join("exists.wav");
    std::fs::write(&p, b"sentinel").unwrap();
    assert!(audivren_media::write_wav(
        &p,
        &Audio {
            rate: 48000,
            channels: 1,
            samples: vec![0.0]
        }
    )
    .is_err());
    assert_eq!(std::fs::read(p).unwrap(), b"sentinel");
}
#[test]
fn ebu_r128_loudness_true_peak_and_degenerate_probe_guards() {
    // 1. Degenerate audio never panics
    for bad in [
        Audio {
            rate: 0,
            channels: 1,
            samples: vec![0.1],
        },
        Audio {
            rate: 48000,
            channels: 0,
            samples: vec![0.1],
        },
        Audio {
            rate: 48000,
            channels: 2,
            samples: vec![],
        },
    ] {
        let p = probe(&bad);
        assert_eq!(p.frames, 0);
        assert!(p.true_peak_dbtp.is_none());
        assert!(p.integrated_lufs.is_none());
    }

    // 2. Calibrated 1.0s stereo 1 kHz sine at -6.02 dBFS peak (amplitude = 0.5)
    let rate = 48000u32;
    let frames = rate as usize;
    let mut samples = Vec::with_capacity(frames * 2);
    for i in 0..frames {
        let s = 0.5 * (2.0 * std::f32::consts::PI * 1000.0 * (i as f32) / (rate as f32)).sin();
        samples.push(s);
        samples.push(s);
    }
    let p = probe(&Audio {
        rate,
        channels: 2,
        samples,
    });
    let tp_dbtp = p.true_peak_dbtp.expect("finite true peak dBTP");
    let lufs = p
        .integrated_lufs
        .expect("finite integrated LUFS for 1s signal");
    assert!(
        (-6.15..=-5.90).contains(&tp_dbtp),
        "unexpected true peak {tp_dbtp}"
    );
    assert!(
        (-6.15..=-5.90).contains(&lufs),
        "unexpected integrated LUFS {lufs}"
    );

    // 3. Crafted FLAC header claiming huge sample count fails cleanly without OOM
    let mut flac = b"fLaC".to_vec();
    flac.push(0x80); // last metadata block, STREAMINFO
    flac.extend_from_slice(&[0x00, 0x00, 34]); // length = 34
    let mut info = [0u8; 34];
    info[0..2].copy_from_slice(&4096u16.to_be_bytes());
    info[2..4].copy_from_slice(&4096u16.to_be_bytes());
    // sample rate 48000 (20 bits), channels 2 (3 bits), bps 16 (5 bits), total samples = 60_000_000 (36 bits)
    let packed: u64 = ((48000u64) << 44) | (1u64 << 41) | (15u64 << 36) | 60_000_000u64;
    info[10..18].copy_from_slice(&packed.to_be_bytes());
    flac.extend_from_slice(&info);
    assert!(decode_lossless(&flac).is_err());

    // 4. Odd-frame 96 kHz Opus roundtrip succeeds when pinned opusenc/opusdec toolchain is present
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    if repo.join(".tools/media/bin/opusenc").is_file() {
        let root = Temp::new();
        let odd_frames = 9601usize; // odd non-48kHz frame count!
        let mut s96 = Vec::with_capacity(odd_frames);
        for i in 0..odd_frames {
            s96.push(0.25 * (2.0 * std::f32::consts::PI * 440.0 * (i as f32) / 96000.0).sin());
        }
        audivren_media::write_wav(
            &root.0.join("odd96.wav"),
            &Audio {
                rate: 96000,
                channels: 1,
                samples: s96,
            },
        )
        .unwrap();
        let report = audivren_media::build_with_toolchain(
            &root.0,
            &repo,
            BuildRequest {
                source: "odd96.wav".into(),
                output_dir: "out".into(),
                codec: Codec::Opus,
                bitrate_kbps: Some(320),
                loop_frames: None,
                trim_frames: None,
                license_ref: "internal-synthetic".into(),
            },
            None,
        )
        .unwrap();
        // Mono Opus bitrate explicitly capped at 256 kbps in metadata
        assert_eq!(report["encoder"]["bitrateKbps"], 320);
        assert_eq!(report["encoder"]["effectiveBitrateKbps"], 256);
        assert_eq!(report["qc"]["truePeak"]["measured"], true);
    }
}
