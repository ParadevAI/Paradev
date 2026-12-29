require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'Composer'
  s.version        = package['version']
  s.summary        = 'Native composer for Paradev'
  s.description    = 'Full-screen SwiftUI composer overlay that tracks the keyboard'
  s.license        = 'MIT'
  s.author         = 'Paradev'
  s.homepage       = 'https://superset.sh'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/nicksupersetsh/superset.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Keep equal to the plugin's podspec: React Native applies only one of the two requirements.
  spm_dependency(s,
    url: 'https://github.com/PostHog/posthog-ios.git',
    requirement: { kind: 'upToNextMinorVersion', minimumVersion: '4.2.2' },
    products: ['PostHog']
  )

  # The plugin's library already contains posthog-ios; a second copy in this one fails the app link with duplicate symbols.
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'EXCLUDED_SOURCE_FILE_NAMES' => '*.o'
  }

  # React Native builds every spm_dependency pod into one directory, and clang allows one umbrella header per directory.
  s.script_phase = {
    :name => 'Remove the umbrella from the exported module map',
    :script => %q(sed -i '' -e 's/umbrella header/header/' -e '/module \* {/d' "${BUILT_PRODUCTS_DIR}/${PRODUCT_MODULE_NAME}.modulemap"),
    :always_out_of_date => '1'
  }

  s.resource_bundles = { 'ComposerResources' => ['Resources/**/*.{strings,stringsdict}'] }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
