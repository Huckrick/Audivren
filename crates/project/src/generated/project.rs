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
#[doc = "`AuthoringAction`"]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
pub enum AuthoringAction {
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
        sound_id: ::uuid::Uuid,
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
        bus_id: ::std::option::Option<::uuid::Uuid>,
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
        target: AuthoringActionVariant3Target,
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
        parameter_id: ::uuid::Uuid,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
        value: AuthoringActionVariant4Value,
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
        parameter_id: ::uuid::Uuid,
        #[serde(default, skip_serializing_if = "::std::option::Option::is_none")]
        unwired: ::std::option::Option<bool>,
        value: f64,
    },
}
#[doc = "`AuthoringActionVariant3Target`"]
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
pub enum AuthoringActionVariant3Target {
    #[serde(rename = "bus")]
    Bus,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for AuthoringActionVariant3Target {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Bus => f.write_str("bus"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for AuthoringActionVariant3Target {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "bus" => Ok(Self::Bus),
            "instance" => Ok(Self::Instance),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for AuthoringActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringActionVariant3Target {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringActionVariant4Value`"]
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
pub struct AuthoringActionVariant4Value(::std::string::String);
impl ::std::ops::Deref for AuthoringActionVariant4Value {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringActionVariant4Value> for ::std::string::String {
    fn from(value: AuthoringActionVariant4Value) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringActionVariant4Value {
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
impl ::std::convert::TryFrom<&str> for AuthoringActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringActionVariant4Value {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringActionVariant4Value {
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
#[doc = "`AuthoringAsset`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"channels\","]
#[doc = "    \"frames\","]
#[doc = "    \"licenseRef\","]
#[doc = "    \"loadPolicy\","]
#[doc = "    \"loop\","]
#[doc = "    \"path\","]
#[doc = "    \"playbackMode\","]
#[doc = "    \"qualityClass\","]
#[doc = "    \"sampleRateHz\","]
#[doc = "    \"sourceHash\","]
#[doc = "    \"trimDb\","]
#[doc = "    \"uuid\""]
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
#[doc = "    \"licenseRef\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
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
#[doc = "    \"path\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 1024,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"playbackMode\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"buffer\","]
#[doc = "        \"media\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"qualityClass\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"critical-sfx\","]
#[doc = "        \"ordinary-sfx\","]
#[doc = "        \"critical-ambience\","]
#[doc = "        \"music\","]
#[doc = "        \"ui\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"sampleRateHz\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 192000.0,"]
#[doc = "      \"minimum\": 8000.0"]
#[doc = "    },"]
#[doc = "    \"sourceHash\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"pattern\": \"^[0-9a-f]{64}$\""]
#[doc = "    },"]
#[doc = "    \"spatial\": {"]
#[doc = "      \"default\": false,"]
#[doc = "      \"type\": \"boolean\""]
#[doc = "    },"]
#[doc = "    \"trimDb\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct AuthoringAsset {
    pub channels: ::std::num::NonZeroU64,
    pub frames: ::std::num::NonZeroU64,
    #[serde(rename = "licenseRef")]
    pub license_ref: AuthoringAssetLicenseRef,
    #[serde(rename = "loadPolicy")]
    pub load_policy: AuthoringAssetLoadPolicy,
    #[serde(rename = "loop")]
    pub loop_: ::std::option::Option<LoopRegion>,
    pub path: AuthoringAssetPath,
    #[serde(rename = "playbackMode")]
    pub playback_mode: AuthoringAssetPlaybackMode,
    #[serde(rename = "qualityClass")]
    pub quality_class: AuthoringAssetQualityClass,
    #[serde(rename = "sampleRateHz")]
    pub sample_rate_hz: i64,
    #[serde(rename = "sourceHash")]
    pub source_hash: AuthoringAssetSourceHash,
    #[serde(default)]
    pub spatial: bool,
    #[serde(rename = "trimDb")]
    pub trim_db: f64,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`AuthoringAssetLicenseRef`"]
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
pub struct AuthoringAssetLicenseRef(::std::string::String);
impl ::std::ops::Deref for AuthoringAssetLicenseRef {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringAssetLicenseRef> for ::std::string::String {
    fn from(value: AuthoringAssetLicenseRef) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringAssetLicenseRef {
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
impl ::std::convert::TryFrom<&str> for AuthoringAssetLicenseRef {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetLicenseRef {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetLicenseRef {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringAssetLicenseRef {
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
#[doc = "`AuthoringAssetLoadPolicy`"]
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
pub enum AuthoringAssetLoadPolicy {
    #[serde(rename = "resident")]
    Resident,
    #[serde(rename = "on-demand")]
    OnDemand,
    #[serde(rename = "media")]
    Media,
}
impl ::std::fmt::Display for AuthoringAssetLoadPolicy {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Resident => f.write_str("resident"),
            Self::OnDemand => f.write_str("on-demand"),
            Self::Media => f.write_str("media"),
        }
    }
}
impl ::std::str::FromStr for AuthoringAssetLoadPolicy {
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
impl ::std::convert::TryFrom<&str> for AuthoringAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetLoadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringAssetPath`"]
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
pub struct AuthoringAssetPath(::std::string::String);
impl ::std::ops::Deref for AuthoringAssetPath {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringAssetPath> for ::std::string::String {
    fn from(value: AuthoringAssetPath) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringAssetPath {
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
impl ::std::convert::TryFrom<&str> for AuthoringAssetPath {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetPath {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetPath {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringAssetPath {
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
#[doc = "`AuthoringAssetPlaybackMode`"]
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
pub enum AuthoringAssetPlaybackMode {
    #[serde(rename = "buffer")]
    Buffer,
    #[serde(rename = "media")]
    Media,
}
impl ::std::fmt::Display for AuthoringAssetPlaybackMode {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Buffer => f.write_str("buffer"),
            Self::Media => f.write_str("media"),
        }
    }
}
impl ::std::str::FromStr for AuthoringAssetPlaybackMode {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "buffer" => Ok(Self::Buffer),
            "media" => Ok(Self::Media),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for AuthoringAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetPlaybackMode {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringAssetQualityClass`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"critical-sfx\","]
#[doc = "    \"ordinary-sfx\","]
#[doc = "    \"critical-ambience\","]
#[doc = "    \"music\","]
#[doc = "    \"ui\""]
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
pub enum AuthoringAssetQualityClass {
    #[serde(rename = "critical-sfx")]
    CriticalSfx,
    #[serde(rename = "ordinary-sfx")]
    OrdinarySfx,
    #[serde(rename = "critical-ambience")]
    CriticalAmbience,
    #[serde(rename = "music")]
    Music,
    #[serde(rename = "ui")]
    Ui,
}
impl ::std::fmt::Display for AuthoringAssetQualityClass {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::CriticalSfx => f.write_str("critical-sfx"),
            Self::OrdinarySfx => f.write_str("ordinary-sfx"),
            Self::CriticalAmbience => f.write_str("critical-ambience"),
            Self::Music => f.write_str("music"),
            Self::Ui => f.write_str("ui"),
        }
    }
}
impl ::std::str::FromStr for AuthoringAssetQualityClass {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "critical-sfx" => Ok(Self::CriticalSfx),
            "ordinary-sfx" => Ok(Self::OrdinarySfx),
            "critical-ambience" => Ok(Self::CriticalAmbience),
            "music" => Ok(Self::Music),
            "ui" => Ok(Self::Ui),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for AuthoringAssetQualityClass {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetQualityClass {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetQualityClass {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringAssetSourceHash`"]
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
pub struct AuthoringAssetSourceHash(::std::string::String);
impl ::std::ops::Deref for AuthoringAssetSourceHash {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringAssetSourceHash> for ::std::string::String {
    fn from(value: AuthoringAssetSourceHash) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringAssetSourceHash {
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
impl ::std::convert::TryFrom<&str> for AuthoringAssetSourceHash {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringAssetSourceHash {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringAssetSourceHash {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringAssetSourceHash {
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
#[doc = "`AuthoringBank`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"budgetBytes\","]
#[doc = "    \"dependencies\","]
#[doc = "    \"dynamicKeep\","]
#[doc = "    \"entryEvents\","]
#[doc = "    \"name\","]
#[doc = "    \"unloadPolicy\","]
#[doc = "    \"uuid\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"budgetBytes\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 9007199254740991.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"dependencies\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"format\": \"uuid\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"dynamicKeep\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"format\": \"uuid\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"entryEvents\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"format\": \"uuid\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"name\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"unloadPolicy\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"stop\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct AuthoringBank {
    #[serde(rename = "budgetBytes")]
    pub budget_bytes: ::std::num::NonZeroU64,
    pub dependencies: ::std::vec::Vec<::uuid::Uuid>,
    #[serde(rename = "dynamicKeep")]
    pub dynamic_keep: ::std::vec::Vec<::uuid::Uuid>,
    #[serde(rename = "entryEvents")]
    pub entry_events: ::std::vec::Vec<::uuid::Uuid>,
    pub name: AuthoringBankName,
    #[serde(rename = "unloadPolicy")]
    pub unload_policy: AuthoringBankUnloadPolicy,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`AuthoringBankName`"]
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
pub struct AuthoringBankName(::std::string::String);
impl ::std::ops::Deref for AuthoringBankName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringBankName> for ::std::string::String {
    fn from(value: AuthoringBankName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringBankName {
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
impl ::std::convert::TryFrom<&str> for AuthoringBankName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringBankName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringBankName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringBankName {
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
#[doc = "`AuthoringBankUnloadPolicy`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"stop\""]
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
pub enum AuthoringBankUnloadPolicy {
    #[serde(rename = "stop")]
    Stop,
}
impl ::std::fmt::Display for AuthoringBankUnloadPolicy {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Stop => f.write_str("stop"),
        }
    }
}
impl ::std::str::FromStr for AuthoringBankUnloadPolicy {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "stop" => Ok(Self::Stop),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for AuthoringBankUnloadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringBankUnloadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringBankUnloadPolicy {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringBinding`"]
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
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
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
pub struct AuthoringBinding {
    #[serde(rename = "parameterId")]
    pub parameter_id: ::uuid::Uuid,
    pub target: AuthoringBindingTarget,
}
#[doc = "`AuthoringBindingTarget`"]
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
pub enum AuthoringBindingTarget {
    #[serde(rename = "gain")]
    Gain,
    #[serde(rename = "pitch")]
    Pitch,
    #[serde(rename = "filter")]
    Filter,
}
impl ::std::fmt::Display for AuthoringBindingTarget {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Gain => f.write_str("gain"),
            Self::Pitch => f.write_str("pitch"),
            Self::Filter => f.write_str("filter"),
        }
    }
}
impl ::std::str::FromStr for AuthoringBindingTarget {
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
impl ::std::convert::TryFrom<&str> for AuthoringBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringBindingTarget {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringBus`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"gainDb\","]
#[doc = "    \"mute\","]
#[doc = "    \"name\","]
#[doc = "    \"parentId\","]
#[doc = "    \"uuid\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"gainDb\": {"]
#[doc = "      \"type\": \"number\","]
#[doc = "      \"maximum\": 24.0,"]
#[doc = "      \"minimum\": -120.0"]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        {"]
#[doc = "          \"type\": \"null\""]
#[doc = "        }"]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct AuthoringBus {
    #[serde(rename = "gainDb")]
    pub gain_db: f64,
    pub mute: bool,
    pub name: AuthoringBusName,
    #[serde(rename = "parentId")]
    pub parent_id: ::std::option::Option<::uuid::Uuid>,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`AuthoringBusName`"]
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
pub struct AuthoringBusName(::std::string::String);
impl ::std::ops::Deref for AuthoringBusName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringBusName> for ::std::string::String {
    fn from(value: AuthoringBusName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringBusName {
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
impl ::std::convert::TryFrom<&str> for AuthoringBusName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringBusName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringBusName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringBusName {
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
#[doc = "`AuthoringEvent`"]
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
#[doc = "    \"maxInstances\","]
#[doc = "    \"priority\","]
#[doc = "    \"uniqueName\","]
#[doc = "    \"uuid\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"actions\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringAction\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 1"]
#[doc = "    },"]
#[doc = "    \"bindings\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringBinding\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 32"]
#[doc = "    },"]
#[doc = "    \"busId\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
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
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct AuthoringEvent {
    pub actions: ::std::vec::Vec<AuthoringAction>,
    #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
    pub bindings: ::std::vec::Vec<AuthoringBinding>,
    #[serde(rename = "busId")]
    pub bus_id: ::uuid::Uuid,
    #[serde(rename = "cooldownMs")]
    pub cooldown_ms: f64,
    #[serde(
        rename = "gainDb",
        default,
        skip_serializing_if = "::std::option::Option::is_none"
    )]
    pub gain_db: ::std::option::Option<f64>,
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
    pub unique_name: AuthoringEventUniqueName,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`AuthoringEventUniqueName`"]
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
pub struct AuthoringEventUniqueName(::std::string::String);
impl ::std::ops::Deref for AuthoringEventUniqueName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringEventUniqueName> for ::std::string::String {
    fn from(value: AuthoringEventUniqueName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringEventUniqueName {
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
impl ::std::convert::TryFrom<&str> for AuthoringEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringEventUniqueName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringEventUniqueName {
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
#[doc = "`AuthoringParameter`"]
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
#[doc = "        \"name\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\","]
#[doc = "        \"values\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"default\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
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
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "        \"name\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\","]
#[doc = "        \"values\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"default\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"maxLength\": 256,"]
#[doc = "          \"minLength\": 1"]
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
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "        \"name\","]
#[doc = "        \"range\","]
#[doc = "        \"scope\","]
#[doc = "        \"smoothingMs\","]
#[doc = "        \"type\","]
#[doc = "        \"unit\","]
#[doc = "        \"uuid\""]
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
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
pub enum AuthoringParameter {
    Variant0 {
        default: AuthoringParameterVariant0Default,
        name: AuthoringParameterVariant0Name,
        scope: AuthoringParameterVariant0Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
        values: ::std::vec::Vec<AuthoringParameterVariant0ValuesItem>,
    },
    Variant1 {
        default: AuthoringParameterVariant1Default,
        name: AuthoringParameterVariant1Name,
        scope: AuthoringParameterVariant1Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
        values: ::std::vec::Vec<AuthoringParameterVariant1ValuesItem>,
    },
    Variant2 {
        curve: ::std::vec::Vec<CurvePoint>,
        default: f64,
        name: AuthoringParameterVariant2Name,
        range: Range,
        scope: AuthoringParameterVariant2Scope,
        #[serde(rename = "smoothingMs")]
        smoothing_ms: f64,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        unit: AuthoringParameterVariant2Unit,
        uuid: ::uuid::Uuid,
    },
}
#[doc = "`AuthoringParameterVariant0Default`"]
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
pub struct AuthoringParameterVariant0Default(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant0Default {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant0Default> for ::std::string::String {
    fn from(value: AuthoringParameterVariant0Default) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant0Default {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant0Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant0Default {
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
#[doc = "`AuthoringParameterVariant0Name`"]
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
pub struct AuthoringParameterVariant0Name(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant0Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant0Name> for ::std::string::String {
    fn from(value: AuthoringParameterVariant0Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant0Name {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant0Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant0Name {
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
#[doc = "`AuthoringParameterVariant0Scope`"]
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
pub enum AuthoringParameterVariant0Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for AuthoringParameterVariant0Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant0Scope {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant0Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringParameterVariant0ValuesItem`"]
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
pub struct AuthoringParameterVariant0ValuesItem(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant0ValuesItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant0ValuesItem> for ::std::string::String {
    fn from(value: AuthoringParameterVariant0ValuesItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant0ValuesItem {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant0ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant0ValuesItem {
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
#[doc = "`AuthoringParameterVariant1Default`"]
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
pub struct AuthoringParameterVariant1Default(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant1Default {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant1Default> for ::std::string::String {
    fn from(value: AuthoringParameterVariant1Default) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant1Default {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant1Default {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant1Default {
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
#[doc = "`AuthoringParameterVariant1Name`"]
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
pub struct AuthoringParameterVariant1Name(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant1Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant1Name> for ::std::string::String {
    fn from(value: AuthoringParameterVariant1Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant1Name {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant1Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant1Name {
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
#[doc = "`AuthoringParameterVariant1Scope`"]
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
pub enum AuthoringParameterVariant1Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for AuthoringParameterVariant1Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant1Scope {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant1Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringParameterVariant1ValuesItem`"]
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
pub struct AuthoringParameterVariant1ValuesItem(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant1ValuesItem {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant1ValuesItem> for ::std::string::String {
    fn from(value: AuthoringParameterVariant1ValuesItem) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant1ValuesItem {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant1ValuesItem {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant1ValuesItem {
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
#[doc = "`AuthoringParameterVariant2Name`"]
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
pub struct AuthoringParameterVariant2Name(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant2Name {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant2Name> for ::std::string::String {
    fn from(value: AuthoringParameterVariant2Name) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant2Name {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant2Name {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant2Name {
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
#[doc = "`AuthoringParameterVariant2Scope`"]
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
pub enum AuthoringParameterVariant2Scope {
    #[serde(rename = "global")]
    Global,
    #[serde(rename = "emitter")]
    Emitter,
    #[serde(rename = "instance")]
    Instance,
}
impl ::std::fmt::Display for AuthoringParameterVariant2Scope {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Global => f.write_str("global"),
            Self::Emitter => f.write_str("emitter"),
            Self::Instance => f.write_str("instance"),
        }
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant2Scope {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant2Scope {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`AuthoringParameterVariant2Unit`"]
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
pub struct AuthoringParameterVariant2Unit(::std::string::String);
impl ::std::ops::Deref for AuthoringParameterVariant2Unit {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringParameterVariant2Unit> for ::std::string::String {
    fn from(value: AuthoringParameterVariant2Unit) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringParameterVariant2Unit {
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
impl ::std::convert::TryFrom<&str> for AuthoringParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringParameterVariant2Unit {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringParameterVariant2Unit {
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
#[doc = "`AuthoringProject`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"title\": \"AuthoringProject\","]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"assets\","]
#[doc = "    \"banks\","]
#[doc = "    \"buses\","]
#[doc = "    \"events\","]
#[doc = "    \"params\","]
#[doc = "    \"projectId\","]
#[doc = "    \"registry\","]
#[doc = "    \"schemaVersion\","]
#[doc = "    \"settings\","]
#[doc = "    \"sounds\","]
#[doc = "    \"workUnits\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"assets\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringAsset\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"banks\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringBank\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"buses\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringBus\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 1"]
#[doc = "    },"]
#[doc = "    \"events\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringEvent\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"licenses\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/LicenseRecord\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000"]
#[doc = "    },"]
#[doc = "    \"params\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringParameter\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"projectId\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    },"]
#[doc = "    \"registry\": {"]
#[doc = "      \"$ref\": \"#/definitions/IdRegistry\""]
#[doc = "    },"]
#[doc = "    \"schemaVersion\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"const\": 1"]
#[doc = "    },"]
#[doc = "    \"settings\": {"]
#[doc = "      \"$ref\": \"#/definitions/Settings\""]
#[doc = "    },"]
#[doc = "    \"sounds\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/AuthoringSound\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"workUnits\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/WorkUnit\""]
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
pub struct AuthoringProject {
    pub assets: ::std::vec::Vec<AuthoringAsset>,
    pub banks: ::std::vec::Vec<AuthoringBank>,
    pub buses: ::std::vec::Vec<AuthoringBus>,
    pub events: ::std::vec::Vec<AuthoringEvent>,
    #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
    pub licenses: ::std::vec::Vec<LicenseRecord>,
    pub params: ::std::vec::Vec<AuthoringParameter>,
    #[serde(rename = "projectId")]
    pub project_id: ::uuid::Uuid,
    pub registry: IdRegistry,
    #[serde(rename = "schemaVersion")]
    pub schema_version: i64,
    pub settings: Settings,
    pub sounds: ::std::vec::Vec<AuthoringSound>,
    #[serde(rename = "workUnits")]
    pub work_units: ::std::vec::Vec<WorkUnit>,
}
#[doc = "`AuthoringSound`"]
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
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"assetId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "            \"$ref\": \"#/definitions/AuthoringStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"single\""]
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"children\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"noRepeat\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"randomGainDb\","]
#[doc = "        \"randomPitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\","]
#[doc = "        \"weights\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"string\","]
#[doc = "            \"format\": \"uuid\""]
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
#[doc = "            \"$ref\": \"#/definitions/AuthoringStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"random\""]
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"string\","]
#[doc = "            \"format\": \"uuid\""]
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
#[doc = "            \"$ref\": \"#/definitions/AuthoringStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"sequence\""]
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"children\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringBinding\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"busId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        \"children\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"type\": \"string\","]
#[doc = "            \"format\": \"uuid\""]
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
#[doc = "            \"$ref\": \"#/definitions/AuthoringStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"layer\""]
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        }"]
#[doc = "      },"]
#[doc = "      \"additionalProperties\": true"]
#[doc = "    },"]
#[doc = "    {"]
#[doc = "      \"type\": \"object\","]
#[doc = "      \"required\": ["]
#[doc = "        \"branches\","]
#[doc = "        \"gainDb\","]
#[doc = "        \"parameterId\","]
#[doc = "        \"pitchSemitones\","]
#[doc = "        \"type\","]
#[doc = "        \"uuid\""]
#[doc = "      ],"]
#[doc = "      \"properties\": {"]
#[doc = "        \"bindings\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringBinding\""]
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
#[doc = "                \"type\": \"string\","]
#[doc = "                \"format\": \"uuid\""]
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
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
#[doc = "        \"maxInstances\": {"]
#[doc = "          \"type\": \"integer\","]
#[doc = "          \"maximum\": 1024.0,"]
#[doc = "          \"minimum\": 1.0"]
#[doc = "        },"]
#[doc = "        \"parameterId\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
#[doc = "        },"]
#[doc = "        \"pitchSemitones\": {"]
#[doc = "          \"type\": \"number\","]
#[doc = "          \"maximum\": 48.0,"]
#[doc = "          \"minimum\": -48.0"]
#[doc = "        },"]
#[doc = "        \"stateOffsets\": {"]
#[doc = "          \"type\": \"array\","]
#[doc = "          \"items\": {"]
#[doc = "            \"$ref\": \"#/definitions/AuthoringStateOffset\""]
#[doc = "          },"]
#[doc = "          \"maxItems\": 32"]
#[doc = "        },"]
#[doc = "        \"type\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"const\": \"switch\""]
#[doc = "        },"]
#[doc = "        \"uuid\": {"]
#[doc = "          \"type\": \"string\","]
#[doc = "          \"format\": \"uuid\""]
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
pub enum AuthoringSound {
    Variant0 {
        #[serde(rename = "assetId")]
        asset_id: ::uuid::Uuid,
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<AuthoringBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::uuid::Uuid>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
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
        state_offsets: ::std::vec::Vec<AuthoringStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
    },
    Variant1 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<AuthoringBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::uuid::Uuid>,
        children: ::std::vec::Vec<::uuid::Uuid>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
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
        state_offsets: ::std::vec::Vec<AuthoringStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
        weights: ::std::vec::Vec<f64>,
    },
    Variant2 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<AuthoringBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::uuid::Uuid>,
        children: ::std::vec::Vec<::uuid::Uuid>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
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
        state_offsets: ::std::vec::Vec<AuthoringStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
    },
    Variant3 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<AuthoringBinding>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::uuid::Uuid>,
        children: ::std::vec::Vec<::uuid::Uuid>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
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
        state_offsets: ::std::vec::Vec<AuthoringStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
    },
    Variant4 {
        #[serde(default, skip_serializing_if = "::std::vec::Vec::is_empty")]
        bindings: ::std::vec::Vec<AuthoringBinding>,
        branches: ::std::vec::Vec<AuthoringSoundVariant4BranchesItem>,
        #[serde(
            rename = "busId",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        bus_id: ::std::option::Option<::uuid::Uuid>,
        #[serde(
            rename = "cooldownMs",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        cooldown_ms: ::std::option::Option<f64>,
        #[serde(rename = "gainDb")]
        gain_db: f64,
        #[serde(
            rename = "maxInstances",
            default,
            skip_serializing_if = "::std::option::Option::is_none"
        )]
        max_instances: ::std::option::Option<::std::num::NonZeroU64>,
        #[serde(rename = "parameterId")]
        parameter_id: ::uuid::Uuid,
        #[serde(rename = "pitchSemitones")]
        pitch_semitones: f64,
        #[serde(
            rename = "stateOffsets",
            default,
            skip_serializing_if = "::std::vec::Vec::is_empty"
        )]
        state_offsets: ::std::vec::Vec<AuthoringStateOffset>,
        #[serde(rename = "type")]
        type_: ::std::string::String,
        uuid: ::uuid::Uuid,
    },
}
#[doc = "`AuthoringSoundVariant4BranchesItem`"]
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
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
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
pub struct AuthoringSoundVariant4BranchesItem {
    #[serde(rename = "soundId")]
    pub sound_id: ::uuid::Uuid,
    pub value: AuthoringSoundVariant4BranchesItemValue,
}
#[doc = "`AuthoringSoundVariant4BranchesItemValue`"]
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
pub struct AuthoringSoundVariant4BranchesItemValue(::std::string::String);
impl ::std::ops::Deref for AuthoringSoundVariant4BranchesItemValue {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringSoundVariant4BranchesItemValue> for ::std::string::String {
    fn from(value: AuthoringSoundVariant4BranchesItemValue) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringSoundVariant4BranchesItemValue {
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
impl ::std::convert::TryFrom<&str> for AuthoringSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringSoundVariant4BranchesItemValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringSoundVariant4BranchesItemValue {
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
#[doc = "`AuthoringStateOffset`"]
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
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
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
pub struct AuthoringStateOffset {
    #[serde(rename = "gainDb")]
    pub gain_db: f64,
    #[serde(rename = "parameterId")]
    pub parameter_id: ::uuid::Uuid,
    pub value: AuthoringStateOffsetValue,
}
#[doc = "`AuthoringStateOffsetValue`"]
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
pub struct AuthoringStateOffsetValue(::std::string::String);
impl ::std::ops::Deref for AuthoringStateOffsetValue {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<AuthoringStateOffsetValue> for ::std::string::String {
    fn from(value: AuthoringStateOffsetValue) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for AuthoringStateOffsetValue {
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
impl ::std::convert::TryFrom<&str> for AuthoringStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for AuthoringStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for AuthoringStateOffsetValue {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for AuthoringStateOffsetValue {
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
#[doc = "`IdRegistry`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"entries\","]
#[doc = "    \"nextId\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"entries\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"$ref\": \"#/definitions/RegistryEntry\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"nextId\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct IdRegistry {
    pub entries: ::std::vec::Vec<RegistryEntry>,
    #[serde(rename = "nextId")]
    pub next_id: ::std::num::NonZeroU64,
}
#[doc = "`LicenseRecord`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"id\","]
#[doc = "    \"name\","]
#[doc = "    \"rights\","]
#[doc = "    \"source\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"name\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"rights\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"enum\": ["]
#[doc = "        \"redistributable\","]
#[doc = "        \"unreviewed\","]
#[doc = "        \"prohibited\""]
#[doc = "      ]"]
#[doc = "    },"]
#[doc = "    \"source\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 2048,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct LicenseRecord {
    pub id: LicenseRecordId,
    pub name: LicenseRecordName,
    pub rights: LicenseRecordRights,
    pub source: LicenseRecordSource,
}
#[doc = "`LicenseRecordId`"]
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
pub struct LicenseRecordId(::std::string::String);
impl ::std::ops::Deref for LicenseRecordId {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<LicenseRecordId> for ::std::string::String {
    fn from(value: LicenseRecordId) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for LicenseRecordId {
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
impl ::std::convert::TryFrom<&str> for LicenseRecordId {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for LicenseRecordId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for LicenseRecordId {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for LicenseRecordId {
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
#[doc = "`LicenseRecordName`"]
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
pub struct LicenseRecordName(::std::string::String);
impl ::std::ops::Deref for LicenseRecordName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<LicenseRecordName> for ::std::string::String {
    fn from(value: LicenseRecordName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for LicenseRecordName {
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
impl ::std::convert::TryFrom<&str> for LicenseRecordName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for LicenseRecordName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for LicenseRecordName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for LicenseRecordName {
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
#[doc = "`LicenseRecordRights`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"enum\": ["]
#[doc = "    \"redistributable\","]
#[doc = "    \"unreviewed\","]
#[doc = "    \"prohibited\""]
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
pub enum LicenseRecordRights {
    #[serde(rename = "redistributable")]
    Redistributable,
    #[serde(rename = "unreviewed")]
    Unreviewed,
    #[serde(rename = "prohibited")]
    Prohibited,
}
impl ::std::fmt::Display for LicenseRecordRights {
    fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
        match *self {
            Self::Redistributable => f.write_str("redistributable"),
            Self::Unreviewed => f.write_str("unreviewed"),
            Self::Prohibited => f.write_str("prohibited"),
        }
    }
}
impl ::std::str::FromStr for LicenseRecordRights {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        match value {
            "redistributable" => Ok(Self::Redistributable),
            "unreviewed" => Ok(Self::Unreviewed),
            "prohibited" => Ok(Self::Prohibited),
            _ => Err("invalid value".into()),
        }
    }
}
impl ::std::convert::TryFrom<&str> for LicenseRecordRights {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for LicenseRecordRights {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for LicenseRecordRights {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
#[doc = "`LicenseRecordSource`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"string\","]
#[doc = "  \"maxLength\": 2048,"]
#[doc = "  \"minLength\": 1"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Serialize, Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[serde(transparent)]
pub struct LicenseRecordSource(::std::string::String);
impl ::std::ops::Deref for LicenseRecordSource {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<LicenseRecordSource> for ::std::string::String {
    fn from(value: LicenseRecordSource) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for LicenseRecordSource {
    type Err = self::error::ConversionError;
    fn from_str(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        if value.chars().count() > 2048usize {
            return Err("longer than 2048 characters".into());
        }
        if value.chars().count() < 1usize {
            return Err("shorter than 1 characters".into());
        }
        Ok(Self(value.to_string()))
    }
}
impl ::std::convert::TryFrom<&str> for LicenseRecordSource {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for LicenseRecordSource {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for LicenseRecordSource {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for LicenseRecordSource {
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
#[doc = "`RegistryEntry`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"deleted\","]
#[doc = "    \"id\","]
#[doc = "    \"uuid\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"deleted\": {"]
#[doc = "      \"type\": \"boolean\""]
#[doc = "    },"]
#[doc = "    \"id\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 4294967295.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct RegistryEntry {
    pub deleted: bool,
    pub id: ::std::num::NonZeroU64,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`Settings`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"maxContainerDepth\","]
#[doc = "    \"sampleRateHz\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"maxContainerDepth\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 16.0,"]
#[doc = "      \"minimum\": 1.0"]
#[doc = "    },"]
#[doc = "    \"sampleRateHz\": {"]
#[doc = "      \"type\": \"integer\","]
#[doc = "      \"maximum\": 192000.0,"]
#[doc = "      \"minimum\": 8000.0"]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct Settings {
    #[serde(rename = "maxContainerDepth")]
    pub max_container_depth: ::std::num::NonZeroU64,
    #[serde(rename = "sampleRateHz")]
    pub sample_rate_hz: i64,
}
#[doc = "`WorkUnit`"]
#[doc = r""]
#[doc = r" <details><summary>JSON schema</summary>"]
#[doc = r""]
#[doc = r" ```json"]
#[doc = "{"]
#[doc = "  \"type\": \"object\","]
#[doc = "  \"required\": ["]
#[doc = "    \"dependencies\","]
#[doc = "    \"name\","]
#[doc = "    \"objects\","]
#[doc = "    \"uuid\""]
#[doc = "  ],"]
#[doc = "  \"properties\": {"]
#[doc = "    \"dependencies\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"format\": \"uuid\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"name\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"maxLength\": 256,"]
#[doc = "      \"minLength\": 1"]
#[doc = "    },"]
#[doc = "    \"objects\": {"]
#[doc = "      \"type\": \"array\","]
#[doc = "      \"items\": {"]
#[doc = "        \"type\": \"string\","]
#[doc = "        \"format\": \"uuid\""]
#[doc = "      },"]
#[doc = "      \"maxItems\": 10000,"]
#[doc = "      \"minItems\": 0"]
#[doc = "    },"]
#[doc = "    \"uuid\": {"]
#[doc = "      \"type\": \"string\","]
#[doc = "      \"format\": \"uuid\""]
#[doc = "    }"]
#[doc = "  },"]
#[doc = "  \"additionalProperties\": true"]
#[doc = "}"]
#[doc = r" ```"]
#[doc = r" </details>"]
#[derive(:: serde :: Deserialize, :: serde :: Serialize, Clone, Debug)]
pub struct WorkUnit {
    pub dependencies: ::std::vec::Vec<::uuid::Uuid>,
    pub name: WorkUnitName,
    pub objects: ::std::vec::Vec<::uuid::Uuid>,
    pub uuid: ::uuid::Uuid,
}
#[doc = "`WorkUnitName`"]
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
pub struct WorkUnitName(::std::string::String);
impl ::std::ops::Deref for WorkUnitName {
    type Target = ::std::string::String;
    fn deref(&self) -> &::std::string::String {
        &self.0
    }
}
impl ::std::convert::From<WorkUnitName> for ::std::string::String {
    fn from(value: WorkUnitName) -> Self {
        value.0
    }
}
impl ::std::str::FromStr for WorkUnitName {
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
impl ::std::convert::TryFrom<&str> for WorkUnitName {
    type Error = self::error::ConversionError;
    fn try_from(value: &str) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<&::std::string::String> for WorkUnitName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: &::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl ::std::convert::TryFrom<::std::string::String> for WorkUnitName {
    type Error = self::error::ConversionError;
    fn try_from(
        value: ::std::string::String,
    ) -> ::std::result::Result<Self, self::error::ConversionError> {
        value.parse()
    }
}
impl<'de> ::serde::Deserialize<'de> for WorkUnitName {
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
