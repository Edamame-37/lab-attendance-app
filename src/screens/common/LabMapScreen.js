import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';

import useDevicePermissionsAndAlerts from '../../hooks/useDevicePermissionsAndAlerts';
import DeviceConditionBanner from '../../components/common/DeviceConditionBanner';
import LabActivitySheet from '../../components/maps/LabActivitySheet';

// Menampilkan peta lokasi laboratorium dan aktivitasnya.
const LabMapScreen = ({ labs = [] }) => {
  const mapRef = useRef(null);
  const [selectedLab, setSelectedLab] = useState(null);
  const [showDeviceStatus, setShowDeviceStatus] = useState(false);

  const {
    locationPermission,
    notificationPermission,
    gpsEnabled,
    coordinates,
    isOnline,
    loading,
    error,
    notificationError,
    requestLocationPermission,
    requestNotificationPermission,
    refreshDeviceStatus,
  } = useDevicePermissionsAndAlerts();

  // Mengambil koordinat laboratorium untuk marker peta.
  const mappedLabs = useMemo(() => {
    return labs
      .map((lab) => {
        const latitude = Number(
          lab.latitude ?? lab.coordinates?.latitude
        );
        const longitude = Number(
          lab.longitude ?? lab.coordinates?.longitude
        );

        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return null;
        }

        return {
          ...lab,
          mapCoordinates: {
            latitude,
            longitude,
          },
        };
      })
      .filter(Boolean);
  }, [labs]);

  // Memindahkan peta ke lokasi pengguna ketika koordinat tersedia.
  useEffect(() => {
    if (coordinates && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          ...coordinates,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        },
        800
      );
    }
  }, [coordinates]);

  // Memusatkan peta ke laboratorium yang dipilih.
  const handleSelectLab = (lab) => {
    setSelectedLab(lab);

    mapRef.current?.animateToRegion(
      {
        ...lab.mapCoordinates,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      },
      500
    );
  };

  // Kembali menampilkan lokasi pengguna.
  const handleMyLocation = () => {
    if (!coordinates) {
      requestLocationPermission();
      return;
    }

    mapRef.current?.animateToRegion(
      {
        ...coordinates,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      },
      800
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Peta Laboratorium</Text>
          <Text style={styles.subtitle}>
            Temukan lokasi dan aktivitas laboratorium
          </Text>
        </View>

        <TouchableOpacity
          style={styles.statusButton}
          onPress={() => setShowDeviceStatus(!showDeviceStatus)}
        >
          <Ionicons
            name="settings-outline"
            size={22}
            color="#2F625B"
          />
        </TouchableOpacity>
      </View>

      {showDeviceStatus ? (
        <View style={styles.statusContainer}>
          <DeviceConditionBanner
            locationPermission={locationPermission}
            notificationPermission={notificationPermission}
            gpsEnabled={gpsEnabled}
            coordinates={coordinates}
            isOnline={isOnline}
            loading={loading}
            error={error}
            notificationError={notificationError}
            requestLocationPermission={requestLocationPermission}
            requestNotificationPermission={requestNotificationPermission}
          />

          <TouchableOpacity
            style={styles.refreshButton}
            onPress={refreshDeviceStatus}
          >
            <Ionicons name="refresh" size={16} color="#FFFFFF" />
            <Text style={styles.refreshText}>Periksa Ulang</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.mapContainer}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_GOOGLE}
          initialRegion={{
            latitude: -7.051,
            longitude: 110.438,
            latitudeDelta: 0.025,
            longitudeDelta: 0.025,
          }}
          showsUserLocation={locationPermission === 'granted' && gpsEnabled}
          showsMyLocationButton={false}
          showsCompass
          showsScale
        >
          {mappedLabs.map((lab, index) => (
            <Marker
              key={lab.id || lab._id || index}
              coordinate={lab.mapCoordinates}
              title={lab.name || lab.labName || `Laboratorium ${index + 1}`}
              description={lab.location || lab.building || 'Laboratorium'}
              pinColor={
                selectedLab?.id === lab.id ? '#D97757' : '#2F625B'
              }
              onPress={() => handleSelectLab(lab)}
            />
          ))}
        </MapView>

        <TouchableOpacity
          style={styles.myLocationButton}
          onPress={handleMyLocation}
        >
          <Ionicons name="locate" size={23} color="#2F625B" />
        </TouchableOpacity>

        {mappedLabs.length === 0 ? (
          <View style={styles.emptyMap}>
            <Ionicons
              name="location-outline"
              size={25}
              color="#737373"
            />
            <Text style={styles.emptyMapText}>
              Belum ada data lokasi laboratorium.
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {mappedLabs.length} laboratorium ditemukan
        </Text>
      </View>

      {selectedLab ? (
        <View style={styles.sheetContainer}>
          <LabActivitySheet
            lab={selectedLab}
            currentSession={selectedLab.currentSession || null}
            nextSession={selectedLab.nextSession || null}
            onClose={() => setSelectedLab(null)}
          />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F3EE',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 15,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#263634',
  },
  subtitle: {
    fontSize: 12,
    color: '#737373',
    marginTop: 4,
  },
  statusButton: {
    backgroundColor: '#DCE9C9',
    padding: 10,
    borderRadius: 10,
  },
  statusContainer: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#2F625B',
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
  },
  refreshText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  mapContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  myLocationButton: {
    position: 'absolute',
    right: 16,
    bottom: 20,
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    elevation: 4,
  },
  emptyMap: {
    position: 'absolute',
    top: 15,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 10,
    elevation: 3,
  },
  emptyMapText: {
    fontSize: 12,
    color: '#737373',
  },
  footer: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    alignItems: 'center',
  },
  footerText: {
    color: '#2F625B',
    fontSize: 12,
    fontWeight: '600',
  },
  sheetContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
});

export default LabMapScreen;