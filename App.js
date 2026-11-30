import React, { useState, useEffect, useRef } from 'react';
import {
  SafeAreaView, View, Text, TouchableOpacity, TextInput,
  FlatList, StyleSheet, Alert, PermissionsAndroid, Platform
} from 'react-native';
import { BleManager } from 'react-native-ble-plx';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';

const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const CHAR_UUID    = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const STORAGE_KEY  = 'xiaoCounterState';

const DEFAULT_STATE = {
  active: 0,
  items: [
    { n: 'Counter 1', c: 0 },
    { n: 'Counter 2', c: 0 },
  ],
};

const bleManager = new BleManager();

export default function App() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [status, setStatus] = useState('Offline');
  const [newName, setNewName] = useState('');
  const deviceRef = useRef(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved) setState(JSON.parse(saved));
    });

    return () => {
      bleManager.stopDeviceScan();
      if (deviceRef.current) deviceRef.current.cancelConnection();
    };
  }, []);

  const requestPermissions = async () => {
    if (Platform.OS !== 'android') return true;
    if (Platform.Version >= 31) {
      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      ]);
      return (
        granted['android.permission.BLUETOOTH_SCAN'] === PermissionsAndroid.RESULTS.GRANTED &&
        granted['android.permission.BLUETOOTH_CONNECT'] === PermissionsAndroid.RESULTS.GRANTED
      );
    } else {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      return granted === PermissionsAndroid.RESULTS.GRANTED;
    }
  };

  const saveAndSync = async (nextState) => {
    setState(nextState);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));

    if (deviceRef.current) {
      try {
        const base64Data = Buffer.from(JSON.stringify(nextState), 'utf-8').toString('base64');
        await deviceRef.current.writeCharacteristicWithResponseForService(
          SERVICE_UUID,
          CHAR_UUID,
          base64Data
        );
      } catch (err) {
        console.warn('BLE write failed:', err.message);
      }
    }
  };

  const connectBoard = async () => {
    const ok = await requestPermissions();
    if (!ok) {
      Alert.alert('Permission needed', 'Bluetooth permissions are required to connect.');
      return;
    }

    setStatus('Scanning...');
    bleManager.startDeviceScan(null, null, async (error, device) => {
      if (error) {
        setStatus('Offline');
        Alert.alert('Scan error', error.message);
        return;
      }

      if (device?.name === 'XIAO-Counter') {
        bleManager.stopDeviceScan();
        setStatus('Connecting...');

        try {
          const connectedDevice = await device.connect();
          if (Platform.OS === 'android') {
            await connectedDevice.requestMTU(512);
          }
          await connectedDevice.discoverAllServicesAndCharacteristics();
          deviceRef.current = connectedDevice;

          connectedDevice.onDisconnected(() => {
            deviceRef.current = null;
            setStatus('Offline');
          });

          const initialChar = await connectedDevice.readCharacteristicForService(
            SERVICE_UUID,
            CHAR_UUID
          );
          if (initialChar?.value) {
            const decoded = Buffer.from(initialChar.value, 'base64').toString('utf-8');
            const parsed = JSON.parse(decoded);
            setState(parsed);
            await AsyncStorage.setItem(STORAGE_KEY, decoded);
          }

          connectedDevice.monitorCharacteristicForService(
            SERVICE_UUID,
            CHAR_UUID,
            (err, characteristic) => {
              if (err || !characteristic?.value) return;
              const decoded = Buffer.from(characteristic.value, 'base64').toString('utf-8');
              setState(JSON.parse(decoded));
              AsyncStorage.setItem(STORAGE_KEY, decoded);
            }
          );

          setStatus('Connected');
        } catch (err) {
          setStatus('Offline');
          Alert.alert('Connection failed', err.message);
        }
      }
    });
  };

  const selectItem = (idx) => saveAndSync({ ...state, active: idx });

  const changeCount = (idx, delta) => {
    const items = state.items.map((item, i) =>
      i === idx ? { ...item, c: Math.max(0, item.c + delta) } : item
    );
    saveAndSync({ ...state, items });
  };

  const deleteItem = (idx) => {
    if (state.items.length <= 1) return;
    const items = state.items.filter((_, i) => i !== idx);
    const active = state.active >= items.length ? 0 : state.active;
    saveAndSync({ active, items });
  };

  const addItem = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    saveAndSync({ ...state, items: [...state.items, { n: trimmed, c: 0 }] });
    setNewName('');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>XIAO Counter</Text>
        <TouchableOpacity
          style={[styles.connectBtn, status === 'Connected' && styles.connectedBtn]}
          onPress={connectBoard}
        >
          <Text style={styles.btnText}>
            {status === 'Connected' ? 'Connected' : 'Connect'}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.statusText}>Status: {status}</Text>

      <FlatList
        data={state.items}
        keyExtractor={(_, idx) => String(idx)}
        renderItem={({ item, index }) => {
          const isActive = index === state.active;
          return (
            <View style={[styles.card, isActive && styles.activeCard]}>
              <TouchableOpacity style={styles.itemInfo} onPress={() => selectItem(index)}>
                <Text style={styles.itemName}>{item.n}</Text>
                <Text style={styles.itemSub}>
                  {isActive ? 'Active on board' : 'Tap to select'}
                </Text>
              </TouchableOpacity>

              <View style={styles.controls}>
                <TouchableOpacity style={styles.stepBtn} onPress={() => changeCount(index, -1)}>
                  <Text style={styles.stepText}>-</Text>
                </TouchableOpacity>
                <Text style={styles.count}>{item.c}</Text>
                <TouchableOpacity style={styles.stepBtn} onPress={() => changeCount(index, 1)}>
                  <Text style={styles.stepText}>+</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.delBtn} onPress={() => deleteItem(index)}>
                  <Text style={styles.delText}>×</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      <View style={styles.addRow}>
        <TextInput
          style={styles.input}
          value={newName}
          onChangeText={setNewName}
          placeholder="New counter name..."
        />
        <TouchableOpacity style={styles.connectBtn} onPress={addItem}>
          <Text style={styles.btnText}>Add</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f6f8', padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '700' },
  statusText: { fontSize: 13, color: '#555', marginBottom: 14 },
  connectBtn: { backgroundColor: '#2563eb', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  connectedBtn: { backgroundColor: '#16a34a' },
  btnText: { color: '#fff', fontWeight: '600' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 12, marginBottom: 10, borderWidth: 2, borderColor: 'transparent' },
  activeCard: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '600' },
  itemSub: { fontSize: 12, color: '#2563eb' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { backgroundColor: '#e5e7eb', width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '700' },
  count: { fontSize: 18, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  delBtn: { backgroundColor: '#fee2e2', width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  delText: { color: '#b91c1c', fontSize: 18, fontWeight: '700' },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: { flex: 1, backgroundColor: '#fff', borderRadius: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#cbd5e1' },
});
