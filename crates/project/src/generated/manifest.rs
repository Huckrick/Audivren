// Generated from protocol.schema.json; do not edit.
#[doc = r" Error types."]
pub mod error {
    #[doc = r" Error from a `TryFrom` or `FromStr` implementation."]
    pub struct ConversionError(::std::borrow::Cow<'static, str>);
    impl ::std::error::Error for ConversionError {}
    impl ::std::fmt::Display for ConversionError {
        fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> Result<(), ::std::fmt::Error> {
            ::std::fmt::Display::fmt(&self.0, f)
        }
    }
    impl ::std::fmt::Debug for ConversionError {
        fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> Result<(), ::std::fmt::Error> {
            ::std::fmt::Debug::fmt(&self.0, f)
        }
    }
    impl From<&'static str> for ConversionError {
        fn from(value: &'static str) -> Self {
            Self(value.into())
        }
    }
    impl From<String> for ConversionError {
        fn from(value: String) -> Self {
            Self(value.into())
        }
    }
}
#[doc = "`ActionTrigger`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"index\","]
#[doc = "    \"on\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"index\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9999.0,"]
#[doc = "      \"minimum\": 0.0"]
#[doc = "    },"]
#[doc = "    \"on\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"start\","]
#[doc = "        \"end\""]
#[doc = "      ]"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct ActionTrigger {
    pub index: i64,
    pub on: ActionTriggerOn,
}
#[doc = "`ActionTriggerOn`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"start\","]
#[doc = "    \"end\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum ActionTriggerOn {
    #[serde(rename = "start")]
    Start,
    #[serde(rename = "end")]
    End,
}
impl ::std::fmt::Display for ActionTriggerOn {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Start => f.write_str("start"),
            Self::End => f.write_str("end"),
        }
    }
}
impl ::std::str::FromStr for ActionTriggerOn {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "start" => Ok(Self::Start),
            "end" => Ok(Self::End),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for ActionTriggerOn {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for ActionTriggerOn {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for ActionTriggerOn {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`BankReference`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"buildId\","]
#[doc = "    \"id\","]
#[doc = "    \"url\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"buildId\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 128,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"url\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 1024,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct BankReference {
    #[serde(rename = "buildId")]
    pub build_id: BankReferenceBuildId,
    pub id: ::std::num::NonZeroU64,
    pub url: BankReferenceUrl,
}
#[doc = "`BankReferenceBuildId`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 128,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct BankReferenceBuildId(::std::string::String);
impl ::std::ops::Deref for BankReferenceBuildId {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<BankReferenceBuildId> for ::std::string::String {
    fn from(value: BankReferenceBuildId) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for BankReferenceBuildId {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 128usize {
            return Err("longer than 128 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for BankReferenceBuildId {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for BankReferenceBuildId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for BankReferenceBuildId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for BankReferenceBuildId {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`BankReferenceUrl`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 1024,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct BankReferenceUrl(::std::string::String);
impl ::std::ops::Deref for BankReferenceUrl {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<BankReferenceUrl> for ::std::string::String {
    fn from(value: BankReferenceUrl) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for BankReferenceUrl {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 1024usize {
            return Err("longer than 1024 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for BankReferenceUrl {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for BankReferenceUrl {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for BankReferenceUrl {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for BankReferenceUrl {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`CurvePoint`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"input\","]
#[doc = "    \"output\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"input\": {"]
#[doc = "      \"type\": \"number\""]
#[doc = "    },"]
#[doc = "    \"output\": {"]
#[doc = "      \"type\": \"number\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct CurvePoint {
    pub input: f64,
    pub output: f64,
}
#[doc = "`LoopRegion`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"endFrame\","]
#[doc = "    \"startFrame\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"endFrame\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9007199254740991.0,"]
#[doc = "      \"minimum\": 0.0"]
#[doc = "    },"]
#[doc = "    \"startFrame\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9007199254740991.0,"]
#[doc = "      \"minimum\": 0.0"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct LoopRegion {
    #[serde(rename = "endFrame")]
    pub end_frame: i64,
    #[serde(rename = "startFrame")]
    pub start_frame: i64,
}
#[doc = "`MediaVariant`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"bytes\","]
#[doc = "    \"codec\","]
#[doc = "    \"mime\","]
#[doc = "    \"url\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"bytes\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9007199254740991.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"codec\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 32,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"mime\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 128,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"url\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 1024,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct MediaVariant {
    pub bytes: ::std::num::NonZeroU64,
    pub codec: MediaVariantCodec,
    pub mime: MediaVariantMime,
    pub url: MediaVariantUrl,
}
#[doc = "`MediaVariantCodec`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 32,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct MediaVariantCodec(::std::string::String);
impl ::std::ops::Deref for MediaVariantCodec {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<MediaVariantCodec> for ::std::string::String {
    fn from(value: MediaVariantCodec) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for MediaVariantCodec {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 32usize {
            return Err("longer than 32 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for MediaVariantCodec {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for MediaVariantCodec {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for MediaVariantCodec {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for MediaVariantCodec {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`MediaVariantMime`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 128,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct MediaVariantMime(::std::string::String);
impl ::std::ops::Deref for MediaVariantMime {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<MediaVariantMime> for ::std::string::String {
    fn from(value: MediaVariantMime) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for MediaVariantMime {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 128usize {
            return Err("longer than 128 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for MediaVariantMime {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for MediaVariantMime {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for MediaVariantMime {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for MediaVariantMime {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`MediaVariantUrl`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 1024,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct MediaVariantUrl(::std::string::String);
impl ::std::ops::Deref for MediaVariantUrl {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<MediaVariantUrl> for ::std::string::String {
    fn from(value: MediaVariantUrl) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for MediaVariantUrl {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 1024usize {
            return Err("longer than 1024 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for MediaVariantUrl {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for MediaVariantUrl {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for MediaVariantUrl {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for MediaVariantUrl {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`Range`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"max\","]
#[doc = "    \"min\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"max\": {"]
#[doc = "      \"type\": \"number\""]
#[doc = "    },"]
#[doc = "    \"min\": {"]
#[doc = "      \"type\": \"number\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct Range {
    pub max: f64,
    pub min: f64,
}
#[doc = "`RuntimeAction`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"oneOf\": ["]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"op\","]
#[doc = "        \"soundId\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"after\": {"]
#[doc = "          \"$ref\": \"#/definitions/ActionTrigger\""]
#[doc = "        },"]
#[doc = "        \"delayMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"fadeInMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"loop\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"play\""]
#[doc = "        },"]
#[doc = "        \"soundId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"unwired\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"ms\","]
#[doc = "        \"op\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"ms\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"delay\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"fadeMs\","]
#[doc = "        \"op\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"after\": {"]
#[doc = "          \"$ref\": \"#/definitions/ActionTrigger\""]
#[doc = "        },"]
#[doc = "        \"delayMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"fadeMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"stopSelf\""]
#[doc = "        },"]
#[doc = "        \"unwired\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"fadeMs\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"op\","]
#[doc = "        \"target\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"after\": {"]
#[doc = "          \"$ref\": \"#/definitions/ActionTrigger\""]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"delayMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"fadeMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"setGain\""]
#[doc = "        },"]
#[doc = "        \"target\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"enum\": ["]
#[doc = "            \"bus\","]
#[doc = "            \"instance\""]
#[doc = "          ]"]
#[doc = "        },"]
#[doc = "        \"unwired\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"op\","]
#[doc = "        \"parameterId\","]
#[doc = "        \"value\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"after\": {"]
#[doc = "          \"$ref\": \"#/definitions/ActionTrigger\""]
#[doc = "        },"]
#[doc = "        \"delayMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"setState\""]
#[doc = "        },"]
#[doc = "        \"parameterId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"unwired\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        },"]
#[doc = "        \"value\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"op\","]
#[doc = "        \"parameterId\","]
#[doc = "        \"value\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"after\": {"]
#[doc = "          \"$ref\": \"#/definitions/ActionTrigger\""]
#[doc = "        },"]
#[doc = "        \"delayMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"op\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"setRTPC\""]
#[doc = "        },"]
#[doc = "        \"parameterId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"unwired\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        },"]
#[doc = "        \"value\": {"]
#[doc = "          \"type\": \"number\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    }"]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
#[serde(untagged)]
pub enum RuntimeAction {
    Variant0 {
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        after: ::std::option::Option<ActionTrigger>,
        #[serde(
            rename = "delayMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        delay_ms: ::std::option::Option<f64>,
        #[serde(
            rename = "fadeInMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        fade_in_ms: ::std::option::Option<f64>,
        #[serde(
            rename = "loop",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        loop_: ::std::option::Option<bool>,
        op: ::std::string::String,
        #[serde(rename = "soundId")]
        sound_id: ::std::num::NonZeroU64,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
    },
    Variant1 {
        ms: f64,
        op: ::std::string::String,
    },
    Variant2 {
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        after: ::std::option::Option<ActionTrigger>,
        #[serde(
            rename = "delayMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        delay_ms: ::std::option::Option<f64>,
        #[serde(rename = "fadeMs")]
        fade_ms: f64,
        op: ::std::string::String,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
    },
    Variant3 {
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        after: ::std::option::Option<ActionTrigger>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(
            rename = "delayMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        delay_ms: ::std::option::Option<f64>,
        #[serde(rename = "fadeMs")]
        fade_ms: f64,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        op: ::std::string::String,
        target: RuntimeActionVariant3Target,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
    },
    Variant4 {
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        after: ::std::option::Option<ActionTrigger>,
        #[serde(
            rename = "delayMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        delay_ms: ::std::option::Option<f64>,
        op: ::std::string::String,
        #[serde(rename = "parameterId")]
        parameter_id: ::std::num::NonZeroU64,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
        value: RuntimeActionVariant4Value,
    },
    Variant5 {
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        after: ::std::option::Option<ActionTrigger>,
        #[serde(
            rename = "delayMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        delay_ms: ::std::option::Option<f64>,
        op: ::std::string::String,
        #[serde(rename = "parameterId")]
        parameter_id: ::std::num::NonZeroU64,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
        value: f64,
    },
}
#[doc = "`RuntimeActionVariant3Target`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"bus\","]
#[doc = "    \"instance\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeActionVariant3Target {
    #[serde(rename = "bus")]
    Bus,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for RuntimeActionVariant3Target {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Bus => f.write_str("bus"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for RuntimeActionVariant3Target {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "bus" => Ok(Self::Bus),
            "instance" => Ok(Self::Instance),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeActionVariant4Value`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeActionVariant4Value(::std::string::String);
impl ::std::ops::Deref for RuntimeActionVariant4Value {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeActionVariant4Value> for ::std::string::String {
    fn from(value: RuntimeActionVariant4Value) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeActionVariant4Value {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeActionVariant4Value {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeAsset`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"channels\","]
#[doc = "    \"frames\","]
#[doc = "    \"id\","]
#[doc = "    \"loadPolicy\","]
#[doc = "    \"loop\","]
#[doc = "    \"playbackMode\","]
#[doc = "    \"sampleRateHz\","]
#[doc = "    \"targetHash\","]
#[doc = "    \"variants\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"channels\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 2.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"frames\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9007199254740991.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"loadPolicy\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"resident\","]
#[doc = "        \"on-demand\","]
#[doc = "        \"media\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"loop\": {"]
#[doc = "      \"anyOf\": ["]
#[doc = "        {"]
#[doc = "          \"$ref\": \"#/definitions/LoopRegion\""]
#[doc = "        },"]
#[doc = "        {"]
#[doc = "          \"type\": \"null\""]
#[doc = "        }"]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"playbackMode\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"buffer\","]
#[doc = "        \"media\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"sampleRateHz\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 192000.0,"]
#[doc = "      \"minimum\": 8000.0"]
#[doc = "    },"]
#[doc = "    \"spatial\": {"]
#[doc = "      \"default\": false,"]
#[doc = "      \"type\": \"boolean\""]
#[doc = "    },"]
#[doc = "    \"targetHash\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"pattern\": \"^[0-9a-f]{64}$\""]
#[doc = "    },"]
#[doc = "    \"trimDb\": {"]
#[doc = "      \"default\": 0,"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
#[doc = "    },"]
#[doc = "    \"variants\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/MediaVariant\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeAsset {
    pub channels: ::std::num::NonZeroU64,
    pub frames: ::std::num::NonZeroU64,
    pub id: ::std::num::NonZeroU64,
    #[serde(rename = "loadPolicy")]
    pub load_policy: RuntimeAssetLoadPolicy,
    #[serde(rename = "loop")]
    pub loop_: ::std::option::Option<LoopRegion>,
    #[serde(rename = "playbackMode")]
    pub playback_mode: RuntimeAssetPlaybackMode,
    #[serde(rename = "sampleRateHz")]
    pub sample_rate_hz: i64,
    #[serde(default)]
    pub spatial: bool,
    #[serde(rename = "targetHash")]
    pub target_hash: RuntimeAssetTargetHash,
    #[serde(rename = "trimDb", default = "defaults::runtime_asset_trim_db")]
    pub trim_db: f64,
    pub variants: ::std::vec::Vec<MediaVariant>,
}
#[doc = "`RuntimeAssetLoadPolicy`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"resident\","]
#[doc = "    \"on-demand\","]
#[doc = "    \"media\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeAssetLoadPolicy {
    #[serde(rename = "resident")]
    Resident,
    #[serde(rename = "on-demand")]
    OnDemand,
    #[serde(rename = "media")]
    Media,
}
impl ::std::fmt::Display for RuntimeAssetLoadPolicy {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Resident => f.write_str("resident"),
            Self::OnDemand => f.write_str("on-demand"),
            Self::Media => f.write_str("media"),
        }
    }
}
impl ::std::str::FromStr for RuntimeAssetLoadPolicy {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "resident" => Ok(Self::Resident),
            "on-demand" => Ok(Self::OnDemand),
            "media" => Ok(Self::Media),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeAssetPlaybackMode`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"buffer\","]
#[doc = "    \"media\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeAssetPlaybackMode {
    #[serde(rename = "buffer")]
    Buffer,
    #[serde(rename = "media")]
    Media,
}
impl ::std::fmt::Display for RuntimeAssetPlaybackMode {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Buffer => f.write_str("buffer"),
            Self::Media => f.write_str("media"),
        }
    }
}
impl ::std::str::FromStr for RuntimeAssetPlaybackMode {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "buffer" => Ok(Self::Buffer),
            "media" => Ok(Self::Media),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeAssetTargetHash`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"pattern\": \"^[0-9a-f]{64}$\""]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeAssetTargetHash(::std::string::String);
impl ::std::ops::Deref for RuntimeAssetTargetHash {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeAssetTargetHash> for ::std::string::String {
    fn from(value: RuntimeAssetTargetHash) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeAssetTargetHash {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        static PATTERN: ::std::sync::LazyLock<::regress::Regex> =
            ::std::sync::LazyLock::new(|| ::regress::Regex::new("^[0-9a-f]{64}$").unwrap());
        if PATTERN.find(value).is_none() {
            return Err("doesn't match pattern \"^[0-9a-f]{64}$\"".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeAssetTargetHash {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeAssetTargetHash {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeAssetTargetHash {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeAssetTargetHash {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeBinding`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"parameterId\","]
#[doc = "    \"target\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"parameterId\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"target\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"gain\","]
#[doc = "        \"pitch\","]
#[doc = "        \"filter\""]
#[doc = "      ]"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeBinding {
    #[serde(rename = "parameterId")]
    pub parameter_id: ::std::num::NonZeroU64,
    pub target: RuntimeBindingTarget,
}
#[doc = "`RuntimeBindingTarget`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"gain\","]
#[doc = "    \"pitch\","]
#[doc = "    \"filter\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeBindingTarget {
    #[serde(rename = "gain")]
    Gain,
    #[serde(rename = "pitch")]
    Pitch,
    #[serde(rename = "filter")]
    Filter,
}
impl ::std::fmt::Display for RuntimeBindingTarget {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Gain => f.write_str("gain"),
            Self::Pitch => f.write_str("pitch"),
            Self::Filter => f.write_str("filter"),
        }
    }
}
impl ::std::str::FromStr for RuntimeBindingTarget {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "gain" => Ok(Self::Gain),
            "pitch" => Ok(Self::Pitch),
            "filter" => Ok(Self::Filter),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeBus`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"gainDb\","]
#[doc = "    \"id\","]
#[doc = "    \"mute\","]
#[doc = "    \"name\","]
#[doc = "    \"parentId\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"gainDb\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
#[doc = "    },"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"mute\": {"]
#[doc = "      \"type\": \"boolean\""]
#[doc = "    },"]
#[doc = "    \"name\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"parentId\": {"]
#[doc = "      \"anyOf\": ["]
#[doc = "        {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        {"]
#[doc = "          \"type\": \"null\""]
#[doc = "        }"]
#[doc = "      ]"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeBus {
    #[serde(rename = "gainDb")]
    pub gain_db: f64,
    pub id: ::std::num::NonZeroU64,
    pub mute: bool,
    pub name: RuntimeBusName,
    #[serde(rename = "parentId")]
    pub parent_id: ::std::option::Option<::std::num::NonZeroU64>,
}
#[doc = "`RuntimeBusName`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeBusName(::std::string::String);
impl ::std::ops::Deref for RuntimeBusName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeBusName> for ::std::string::String {
    fn from(value: RuntimeBusName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeBusName {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeBusName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeBusName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeBusName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeBusName {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeEvent`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"actions\","]
#[doc = "    \"busId\","]
#[doc = "    \"cooldownMs\","]
#[doc = "    \"id\","]
#[doc = "    \"maxInstances\","]
#[doc = "    \"priority\","]
#[doc = "    \"uniqueName\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"actions\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeAction\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 1"]
#[doc = "    },"]
#[doc = "    \"bindings\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 32"]
#[doc = "    },"]
#[doc = "    \"busId\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"cooldownMs\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 3600000.0,"]
#[doc = "      \"minimum\": 0.0"]
#[doc = "    },"]
#[doc = "    \"gainDb\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
#[doc = "    },"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"maxInstances\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 1024.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"pitchSemitones\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 48.0,"]
#[doc = "      \"minimum\": -48.0"]
#[doc = "    },"]
#[doc = "    \"priority\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 100.0,"]
#[doc = "      \"minimum\": 0.0"]
#[doc = "    },"]
#[doc = "    \"uniqueName\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeEvent {
    pub actions: ::std::vec::Vec<RuntimeAction>,
    #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
    pub bindings: ::std::vec::Vec<RuntimeBinding>,
    #[serde(rename = "busId")]
    pub bus_id: ::std::num::NonZeroU64,
    #[serde(rename = "cooldownMs")]
    pub cooldown_ms: f64,
    #[serde(
        rename = "gainDb",
        default,
        skip_serializing_if = "::std::option::Option::is_none"
    )]
    pub gain_db: ::std::option::Option<f64>,
    pub id: ::std::num::NonZeroU64,
    #[serde(rename = "maxInstances")]
    pub max_instances: ::std::num::NonZeroU64,
    #[serde(
        rename = "pitchSemitones",
        default,
        skip_serializing_if = "::std::option::Option::is_none"
    )]
    pub pitch_semitones: ::std::option::Option<f64>,
    pub priority: i64,
    #[serde(rename = "uniqueName")]
    pub unique_name: RuntimeEventUniqueName,
}
#[doc = "`RuntimeEventUniqueName`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeEventUniqueName(::std::string::String);
impl ::std::ops::Deref for RuntimeEventUniqueName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeEventUniqueName> for ::std::string::String {
    fn from(value: RuntimeEventUniqueName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeEventUniqueName {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeEventUniqueName {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeManifest`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"title\": \"RuntimeManifest\","]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"assets\","]
#[doc = "    \"banks\","]
#[doc = "    \"buildId\","]
#[doc = "    \"buses\","]
#[doc = "    \"events\","]
#[doc = "    \"idMapVersion\","]
#[doc = "    \"mediaVariants\","]
#[doc = "    \"params\","]
#[doc = "    \"requiredFeatures\","]
#[doc = "    \"runtimeRange\","]
#[doc = "    \"schemaVersion\","]
#[doc = "    \"sounds\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"assets\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeAsset\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"banks\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/BankReference\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"buildId\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 128,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"buses\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeBus\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 1"]
#[doc = "    },"]
#[doc = "    \"events\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeEvent\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"idMapVersion\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"mediaVariants\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"maxLength\": 128,"]
#[doc = "        \"minLength\": 1"]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"params\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeParameter\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"requiredFeatures\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"maxLength\": 64,"]
#[doc = "        \"minLength\": 1"]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"runtimeRange\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 64,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"schemaVersion\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"const\": 1"]
#[doc = "    },"]
#[doc = "    \"sounds\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RuntimeSound\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeManifest {
    pub assets: ::std::vec::Vec<RuntimeAsset>,
    pub banks: ::std::vec::Vec<BankReference>,
    #[serde(rename = "buildId")]
    pub build_id: RuntimeManifestBuildId,
    pub buses: ::std::vec::Vec<RuntimeBus>,
    pub events: ::std::vec::Vec<RuntimeEvent>,
    #[serde(rename = "idMapVersion")]
    pub id_map_version: ::std::num::NonZeroU64,
    #[serde(rename = "mediaVariants")]
    pub media_variants: ::std::vec::Vec<RuntimeManifestMediaVariantsItem>,
    pub params: ::std::vec::Vec<RuntimeParameter>,
    #[serde(rename = "requiredFeatures")]
    pub required_features: ::std::vec::Vec<RuntimeManifestRequiredFeaturesItem>,
    #[serde(rename = "runtimeRange")]
    pub runtime_range: RuntimeManifestRuntimeRange,
    #[serde(rename = "schemaVersion")]
    pub schema_version: i64,
    pub sounds: ::std::vec::Vec<RuntimeSound>,
}
#[doc = "`RuntimeManifestBuildId`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 128,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeManifestBuildId(::std::string::String);
impl ::std::ops::Deref for RuntimeManifestBuildId {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeManifestBuildId> for ::std::string::String {
    fn from(value: RuntimeManifestBuildId) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeManifestBuildId {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 128usize {
            return Err("longer than 128 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeManifestBuildId {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeManifestBuildId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeManifestBuildId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeManifestBuildId {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeManifestMediaVariantsItem`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 128,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeManifestMediaVariantsItem(::std::string::String);
impl ::std::ops::Deref for RuntimeManifestMediaVariantsItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeManifestMediaVariantsItem> for ::std::string::String {
    fn from(value: RuntimeManifestMediaVariantsItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeManifestMediaVariantsItem {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 128usize {
            return Err("longer than 128 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeManifestMediaVariantsItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeManifestMediaVariantsItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeManifestMediaVariantsItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeManifestMediaVariantsItem {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeManifestRequiredFeaturesItem`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 64,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeManifestRequiredFeaturesItem(::std::string::String);
impl ::std::ops::Deref for RuntimeManifestRequiredFeaturesItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeManifestRequiredFeaturesItem> for ::std::string::String {
    fn from(value: RuntimeManifestRequiredFeaturesItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeManifestRequiredFeaturesItem {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 64usize {
            return Err("longer than 64 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeManifestRequiredFeaturesItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeManifestRequiredFeaturesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeManifestRequiredFeaturesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeManifestRequiredFeaturesItem {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeManifestRuntimeRange`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 64,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeManifestRuntimeRange(::std::string::String);
impl ::std::ops::Deref for RuntimeManifestRuntimeRange {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeManifestRuntimeRange> for ::std::string::String {
    fn from(value: RuntimeManifestRuntimeRange) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeManifestRuntimeRange {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 64usize {
            return Err("longer than 64 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeManifestRuntimeRange {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeManifestRuntimeRange {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeManifestRuntimeRange {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeManifestRuntimeRange {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameter`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"oneOf\": ["]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"default\","]
#[doc = "        \"id\","]
#[doc = "        \"name\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"values\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"default\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"name\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        },"]
#[doc = "        \"scope\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"enum\": ["]
#[doc = "            \"global\","]
#[doc = "            \"emitter\","]
#[doc = "            \"instance\""]
#[doc = "          ]"]
#[doc = "        },"]
#[doc = "        \"smoothingMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"state\""]
#[doc = "        },"]
#[doc = "        \"values\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"string\","]
#[doc = "            \"maxLength\": 256,"]
#[doc = "            \"minLength\": 1"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"default\","]
#[doc = "        \"id\","]
#[doc = "        \"name\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"values\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"default\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"name\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        },"]
#[doc = "        \"scope\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"enum\": ["]
#[doc = "            \"global\","]
#[doc = "            \"emitter\","]
#[doc = "            \"instance\""]
#[doc = "          ]"]
#[doc = "        },"]
#[doc = "        \"smoothingMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"switch\""]
#[doc = "        },"]
#[doc = "        \"values\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"string\","]
#[doc = "            \"maxLength\": 256,"]
#[doc = "            \"minLength\": 1"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"curve\","]
#[doc = "        \"default\","]
#[doc = "        \"id\","]
#[doc = "        \"name\","]
#[doc = "        \"range\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"unit\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"curve\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/CurvePoint\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 2"]
#[doc = "        },"]
#[doc = "        \"default\": {"]
#[doc = "          \"type\": \"number\""]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"name\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        },"]
#[doc = "        \"range\": {"]
#[doc = "          \"$ref\": \"#/definitions/Range\""]
#[doc = "        },"]
#[doc = "        \"scope\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"enum\": ["]
#[doc = "            \"global\","]
#[doc = "            \"emitter\","]
#[doc = "            \"instance\""]
#[doc = "          ]"]
#[doc = "        },"]
#[doc = "        \"smoothingMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 60000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"rtpc\""]
#[doc = "        },"]
#[doc = "        \"unit\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 32,"]
#[doc = "          \"minLength\": 1"]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    }"]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
#[serde(untagged)]
pub enum RuntimeParameter {
    Variant0 {
        default: RuntimeParameterVariant0Default,
        id: ::std::num::NonZeroU64,
        name: RuntimeParameterVariant0Name,
        scope: RuntimeParameterVariant0Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        values: ::std::vec::Vec<RuntimeParameterVariant0ValuesItem>,
    },
    Variant1 {
        default: RuntimeParameterVariant1Default,
        id: ::std::num::NonZeroU64,
        name: RuntimeParameterVariant1Name,
        scope: RuntimeParameterVariant1Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        values: ::std::vec::Vec<RuntimeParameterVariant1ValuesItem>,
    },
    Variant2 {
        curve: ::std::vec::Vec<CurvePoint>,
        default: f64,
        id: ::std::num::NonZeroU64,
        name: RuntimeParameterVariant2Name,
        range: Range,
        scope: RuntimeParameterVariant2Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        unit: RuntimeParameterVariant2Unit,
    },
}
#[doc = "`RuntimeParameterVariant0Default`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant0Default(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant0Default {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant0Default> for ::std::string::String {
    fn from(value: RuntimeParameterVariant0Default) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant0Default {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant0Default {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant0Name`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant0Name(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant0Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant0Name> for ::std::string::String {
    fn from(value: RuntimeParameterVariant0Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant0Name {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant0Name {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant0Scope`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"global\","]
#[doc = "    \"emitter\","]
#[doc = "    \"instance\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeParameterVariant0Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for RuntimeParameterVariant0Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant0Scope {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "global" => Ok(Self::Global),
            "emitter" => Ok(Self::Emitter),
            "instance" => Ok(Self::Instance),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeParameterVariant0ValuesItem`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant0ValuesItem(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant0ValuesItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant0ValuesItem> for ::std::string::String {
    fn from(value: RuntimeParameterVariant0ValuesItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant0ValuesItem {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant0ValuesItem {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant1Default`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant1Default(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant1Default {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant1Default> for ::std::string::String {
    fn from(value: RuntimeParameterVariant1Default) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant1Default {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant1Default {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant1Name`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant1Name(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant1Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant1Name> for ::std::string::String {
    fn from(value: RuntimeParameterVariant1Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant1Name {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant1Name {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant1Scope`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"global\","]
#[doc = "    \"emitter\","]
#[doc = "    \"instance\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeParameterVariant1Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for RuntimeParameterVariant1Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant1Scope {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "global" => Ok(Self::Global),
            "emitter" => Ok(Self::Emitter),
            "instance" => Ok(Self::Instance),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeParameterVariant1ValuesItem`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant1ValuesItem(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant1ValuesItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant1ValuesItem> for ::std::string::String {
    fn from(value: RuntimeParameterVariant1ValuesItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant1ValuesItem {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant1ValuesItem {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant2Name`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant2Name(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant2Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant2Name> for ::std::string::String {
    fn from(value: RuntimeParameterVariant2Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant2Name {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant2Name {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeParameterVariant2Scope`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"global\","]
#[doc = "    \"emitter\","]
#[doc = "    \"instance\""]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(
    :: serde :: Deserialize,
    :: serde :: Serialize,
    Clone,
    Copy,
    Debug,
    Eq,
    Hash,
    Ord,
    PartialEq,
    PartialOrd,
)]
pub enum RuntimeParameterVariant2Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for RuntimeParameterVariant2Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant2Scope {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "global" => Ok(Self::Global),
            "emitter" => Ok(Self::Emitter),
            "instance" => Ok(Self::Instance),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`RuntimeParameterVariant2Unit`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 32,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeParameterVariant2Unit(::std::string::String);
impl ::std::ops::Deref for RuntimeParameterVariant2Unit {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeParameterVariant2Unit> for ::std::string::String {
    fn from(value: RuntimeParameterVariant2Unit) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeParameterVariant2Unit {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 32usize {
            return Err("longer than 32 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeParameterVariant2Unit {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeSound`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"oneOf\": ["]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"assetId\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"id\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"assetId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"cooldownMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"single\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"children\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"id\","]
#[doc = "        \"noRepeat\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"randomGainDb\","]
#[doc = "        \"randomPitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"weights\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"integer\","]
#[doc = "            \"maximum\": 4294967295.0,"]
#[doc = "            \"minimum\": 1.0"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        },"]
#[doc = "        \"cooldownMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"noRepeat\": {"]
#[doc = "          \"type\": \"boolean\""]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"randomGainDb\": {"]
#[doc = "          \"$ref\": \"#/definitions/Range\""]
#[doc = "        },"]
#[doc = "        \"randomPitchSemitones\": {"]
#[doc = "          \"$ref\": \"#/definitions/Range\""]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"random\""]
#[doc = "        },"]
#[doc = "        \"weights\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"number\","]
#[doc = "            \"minimum\": 0.0"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"children\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"id\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"integer\","]
#[doc = "            \"maximum\": 4294967295.0,"]
#[doc = "            \"minimum\": 1.0"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        },"]
#[doc = "        \"cooldownMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"sequence\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"children\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"id\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"integer\","]
#[doc = "            \"maximum\": 4294967295.0,"]
#[doc = "            \"minimum\": 1.0"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        },"]
#[doc = "        \"cooldownMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"layer\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"branches\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"id\","]
#[doc = "        \"parameterId\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"branches\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"object\","]
#[doc = "            \"required\": ["]
#[doc = "              \"soundId\","]
#[doc = "              \"value\""]
#[doc = "            ],"]
#[doc = "            \"properties\": {"]
#[doc = "              \"soundId\": {"]
#[doc = "                \"type\": \"integer\","]
#[doc = "                \"maximum\": 4294967295.0,"]
#[doc = "                \"minimum\": 1.0"]
#[doc = "              },"]
#[doc = "              \"value\": {"]
#[doc = "                \"type\": \"string\","]
#[doc = "                \"maxLength\": 256,"]
#[doc = "                \"minLength\": 1"]
#[doc = "              }"]
#[doc = "            },"]
#[doc = "            \"additionalProperties\": true"]
#[doc = "          },"]
#[doc = "          \"maxItems\": 10000,"]
#[doc = "          \"minItems\": 1"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"cooldownMs\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 3600000.0,"]
#[doc = "          \"minimum\": 0.0"]
#[doc = "        },"]
#[doc = "        \"gainDb\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 24.0,"]
#[doc = "          \"minimum\": -120.0"]
#[doc = "        },"]
#[doc = "        \"id\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"parameterId\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 4294967295.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/RuntimeStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"switch\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    }"]
#[doc = "  ]"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
#[serde(untagged)]
pub enum RuntimeSound {
    Variant0 {
        #[serde(rename = "assetId")]
        asset_id: ::std::num::NonZeroU64,
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<RuntimeBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        id: ::std::num::NonZeroU64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<RuntimeStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
    },
    Variant1 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<RuntimeBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        children: ::std::vec::Vec<::std::num::NonZeroU64>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        id: ::std::num::NonZeroU64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "noRepeat")]
        no_repeat: bool,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(rename = "randomGainDb")]
        random_gain_db: Range,
        #[serde(rename = "randomPitchSemitones")]
        random_pitch_semitones: Range,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<RuntimeStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        weights: ::std::vec::Vec<f64>,
    },
    Variant2 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<RuntimeBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        children: ::std::vec::Vec<::std::num::NonZeroU64>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        id: ::std::num::NonZeroU64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<RuntimeStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
    },
    Variant3 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<RuntimeBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        children: ::std::vec::Vec<::std::num::NonZeroU64>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        id: ::std::num::NonZeroU64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<RuntimeStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
    },
    Variant4 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<RuntimeBinding>,
        branches: ::std::vec::Vec<RuntimeSoundVariant4BranchesItem>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        id: ::std::num::NonZeroU64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "parameterId")]
        parameter_id: ::std::num::NonZeroU64,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<RuntimeStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
    },
}
#[doc = "`RuntimeSoundVariant4BranchesItem`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"soundId\","]
#[doc = "    \"value\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"soundId\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"value\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeSoundVariant4BranchesItem {
    #[serde(rename = "soundId")]
    pub sound_id: ::std::num::NonZeroU64,
    pub value: RuntimeSoundVariant4BranchesItemValue,
}
#[doc = "`RuntimeSoundVariant4BranchesItemValue`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeSoundVariant4BranchesItemValue(::std::string::String);
impl ::std::ops::Deref for RuntimeSoundVariant4BranchesItemValue {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeSoundVariant4BranchesItemValue> for ::std::string::String {
    fn from(value: RuntimeSoundVariant4BranchesItemValue) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeSoundVariant4BranchesItemValue {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeSoundVariant4BranchesItemValue {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = "`RuntimeStateOffset`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"gainDb\","]
#[doc = "    \"parameterId\","]
#[doc = "    \"value\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"gainDb\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
#[doc = "    },"]
#[doc = "    \"parameterId\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"value\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RuntimeStateOffset {
    #[serde(rename = "gainDb")]
    pub gain_db: f64,
    #[serde(rename = "parameterId")]
    pub parameter_id: ::std::num::NonZeroU64,
    pub value: RuntimeStateOffsetValue,
}
#[doc = "`RuntimeStateOffsetValue`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 256,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct RuntimeStateOffsetValue(::std::string::String);
impl ::std::ops::Deref for RuntimeStateOffsetValue {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<RuntimeStateOffsetValue> for ::std::string::String {
    fn from(value: RuntimeStateOffsetValue) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for RuntimeStateOffsetValue {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 256usize {
            return Err("longer than 256 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for RuntimeStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for RuntimeStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for RuntimeStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for RuntimeStateOffsetValue {
    fn deserialize<D>(deserializer: D) -> ::std::result::Result<Self, D::Error>
    where
        D: ::serde::Deserializer<'de>,
    {
        ::std::string::String::deserialize(deserializer)?
            .parse()
            .map_err(|e: self::error::ConversionError| {
                <D::Error as ::serde::de::Error>::custom(e.to_string())
            })
    }
}
#[doc = r" Generation of default values for serde."]
pub mod defaults {
    pub(super) fn runtime_asset_trim_db() -> f64 {
        0_f64
    }
}
