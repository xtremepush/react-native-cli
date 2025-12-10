require 'json'

Pod::Spec.new do |s|
  s.name         = "react-native-xtremepush"
  s.version      = "1.0.0"
  s.summary      = "XtremePush React Native CLI"
  s.description  = "React Native CLI tool for XtremePush iOS SDK"
  s.homepage     = "https://docs.xtremepush.com"
  s.license      = "MIT"
  s.author       = { "Xtremepush" => "support@xtremepush.com" }
  s.platform     = :ios, "12.0"
  s.source       = { :git => "https://github.com/xtremepush/xtremepush-expo-plugin.git", :tag => "v#{s.version}" }
  s.source_files = "RNXtremepushReact.{h,m}"
  s.requires_arc = true

  s.dependency "React-Core"
  s.dependency "Xtremepush-iOS-SDK"
end