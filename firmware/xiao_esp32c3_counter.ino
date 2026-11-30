#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <Preferences.h>
#include <ArduinoJson.h>

#define BTN_COUNT_PIN D1   // +1 to active item
#define BTN_NEXT_PIN  D2   // Switch to next item in list

#define SERVICE_UUID  "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHAR_UUID     "beb5483e-36e1-4688-b7f5-ea07361b26a8"

Preferences prefs;
BLECharacteristic* pCharacteristic = nullptr;
bool deviceConnected = false;

String stateJson = "{\"active\":0,\"items\":[{\"n\":\"Counter 1\",\"c\":0},{\"n\":\"Counter 2\",\"c\":0}]}";

unsigned long lastCountPress = 0;
unsigned long lastNextPress = 0;
const unsigned long debounceMs = 220;

void saveState() {
  prefs.begin("counterApp", false);
  prefs.putString("state", stateJson);
  prefs.end();
}

void loadState() {
  prefs.begin("counterApp", true);
  if (prefs.isKey("state")) {
    stateJson = prefs.getString("state", stateJson);
  }
  prefs.end();
}

void pushStateToApp() {
  if (pCharacteristic != nullptr) {
    pCharacteristic->setValue(stateJson.c_str());
    if (deviceConnected) {
      pCharacteristic->notify();
    }
  }
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) override {
    deviceConnected = true;
    Serial.println("App connected");
  }
  void onDisconnect(BLEServer* pServer) override {
    deviceConnected = false;
    Serial.println("App disconnected - restarting advertising");
    BLEDevice::startAdvertising();
  }
};

class CharCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pChar) override {
    String rx = pChar->getValue();
    if (rx.length() > 0) {
      JsonDocument doc;
      if (!deserializeJson(doc, rx)) {
        stateJson = rx;
        saveState();
        pChar->setValue(stateJson.c_str());
        Serial.println("Updated from app: " + stateJson);
      }
    }
  }
};

void updateBoardState(bool incrementCount, bool nextItem) {
  JsonDocument doc;
  if (deserializeJson(doc, stateJson)) return;

  JsonArray items = doc["items"].as<JsonArray>();
  if (items.size() == 0) return;

  int active = doc["active"] | 0;
  if (active >= (int)items.size()) active = 0;

  if (nextItem) {
    active = (active + 1) % items.size();
    doc["active"] = active;
  }

  if (incrementCount) {
    int c = items[active]["c"] | 0;
    items[active]["c"] = c + 1;
  }

  stateJson = "";
  serializeJson(doc, stateJson);
  saveState();
  pushStateToApp();

  Serial.printf("Active: %s | Count: %d\n",
                items[active]["n"].as<const char*>(),
                items[active]["c"].as<int>());
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_COUNT_PIN, INPUT_PULLUP);
  pinMode(BTN_NEXT_PIN, INPUT_PULLUP);

  loadState();

  BLEDevice::init("XIAO-Counter");
  BLEDevice::setMTU(512);

  BLEServer* pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());

  BLEService* pService = pServer->createService(SERVICE_UUID);
  pCharacteristic = pService->createCharacteristic(
    CHAR_UUID,
    BLECharacteristic::PROPERTY_READ |
    BLECharacteristic::PROPERTY_WRITE |
    BLECharacteristic::PROPERTY_NOTIFY
  );

  pCharacteristic->addDescriptor(new BLE2902());
  pCharacteristic->setCallbacks(new CharCallbacks());
  pCharacteristic->setValue(stateJson.c_str());

  pService->start();
  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  BLEDevice::startAdvertising();

  Serial.println("XIAO Counter ready. State: " + stateJson);
}

void loop() {
  unsigned long now = millis();

  if (digitalRead(BTN_COUNT_PIN) == LOW && (now - lastCountPress > debounceMs)) {
    lastCountPress = now;
    updateBoardState(true, false);
  }

  if (digitalRead(BTN_NEXT_PIN) == LOW && (now - lastNextPress > debounceMs)) {
    lastNextPress = now;
    updateBoardState(false, true);
  }
}
