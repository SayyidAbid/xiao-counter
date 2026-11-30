# XIAO ESP32C3 BLE Counter App

A React Native (Expo) + XIAO ESP32C3 two-way Bluetooth Low Energy counter app that works both offline and online.

## Build the Android APK on GitHub
1. Upload all files in this folder to a GitHub repository (on the `main` branch).
2. Open the **Actions** tab on GitHub and wait for **Build Android APK** to finish.
3. Download **`xiao-counter-apk`** from the **Artifacts** section at the bottom of the workflow run.

## Firmware
Flash `firmware/xiao_esp32c3_counter.ino` to your Seeed Studio XIAO ESP32C3 using Arduino IDE (requires the `ArduinoJson` library).
- **D1 -> GND**: Count (+1)
- **D2 -> GND**: Next item in list
