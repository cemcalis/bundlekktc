# Local toolchain environment for native builds. No global shell config is modified.
# Usage:  source scripts/env.sh
# Installed with Homebrew (no sudo): openjdk@17, watchman. Android SDK lives in ~/Library/Android/sdk.
export JAVA_HOME="/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
