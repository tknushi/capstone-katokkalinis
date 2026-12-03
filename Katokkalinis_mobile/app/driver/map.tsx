import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import DriverHotbar from "../../components/DriverHotbar";
import KatokLogo from "../../components/KatokLogo";
import TopNotificationBanner from "../../components/TopNotificationBanner";
import { getStoredAuthToken } from "../../services/api";
import {
  AssignedTruckInfo,
  getDriverAssignedRoutes,
  resolveMyAssignedTruck,
} from "../../services/driver";

function normalizeStops(route: any): Array<{
  name: string;
  purok?: string | null;
  status: string;
  estimated_time?: string | null;
  arrival_time?: string | null;
  completed_at?: string | null;
}> {
  if (!route) return [];
  if (Array.isArray(route.collection_stops) && route.collection_stops.length > 0) {
    return route.collection_stops.map((s: any, idx: number) => ({
      name: String(s?.name || s?.location_name || `Stop ${idx + 1}`),
      purok: s?.purok || null,
      status: String(s?.status || "pending").toLowerCase(),
      estimated_time: s?.estimated_time || null,
      arrival_time: s?.arrival_time || null,
      completed_at: s?.completed_at || null,
    }));
  }
  if (Array.isArray(route.stops) && route.stops.length > 0) {
    return route.stops.map((s: any, idx: number) => ({
      name: String(s?.location_name || s?.name || `Stop ${idx + 1}`),
      purok: s?.purok || null,
      status: String(s?.status || "pending").toLowerCase(),
      estimated_time: s?.estimated_time || null,
      arrival_time: null,
      completed_at: null,
    }));
  }
  const fallbackName = route.barangay_name || route.barangay?.name || route.route_name;
  return fallbackName ? [{ name: String(fallbackName), status: String(route.status || "pending").toLowerCase() }] : [];
}

function getStatusBadgeColors(status: string): { bg: string; color: string; label: string } {
  const s = String(status || "scheduled").toLowerCase();
  if (s === "ongoing" || s === "in_progress") {
    return { bg: "#DCFCE7", color: "#15803D", label: "IN PROGRESS" };
  }
  if (s === "completed") {
    return { bg: "#E0F2FE", color: "#0369A1", label: "COMPLETED" };
  }
  if (s === "delayed") {
    return { bg: "#FEE2E2", color: "#B91C1C", label: "DELAYED" };
  }
  return { bg: "#FEF3C7", color: "#B45309", label: s.replace(/_/g, " ").toUpperCase() };
}

export default function DriverRouteMapScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assignedTruck, setAssignedTruck] = useState<AssignedTruckInfo | null>(null);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [banner, setBanner] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: "info" | "success" | "warning" | "alert";
  }>({ visible: false, title: "", message: "", type: "info" });

  const loadRouteData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const token = await getStoredAuthToken();
        if (!token) {
          router.replace("/driver/login" as any);
          return;
        }

        const [truck, schedRes] = await Promise.all([
          resolveMyAssignedTruck(),
          getDriverAssignedRoutes(),
        ]);

        if ((schedRes as any)?.status === 401) {
          router.replace("/driver/login" as any);
          return;
        }

        setAssignedTruck(truck || null);
        const rawList = Array.isArray(schedRes) ? schedRes : [];
        const activeList = rawList.filter((r: any) =>
          ["ongoing", "in_progress", "scheduled", "pending", "delayed"].includes(
            String(r?.status || "").toLowerCase()
          )
        );
        setSchedules(activeList);
        setSelectedIdx((prev) => (prev < activeList.length ? prev : 0));
      } catch {
        setBanner({
          visible: true,
          title: "Connection Error",
          message: "Unable to load assigned routes from server.",
          type: "alert",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useFocusEffect(
    useCallback(() => {
      loadRouteData(false);
      const syncTimer = setInterval(() => {
        if (AppState.currentState === "active") {
          loadRouteData(true);
        }
      }, 30000);
      return () => clearInterval(syncTimer);
    }, [loadRouteData])
  );

  const activeRoute = schedules[selectedIdx] || null;
  const stops = useMemo(() => normalizeStops(activeRoute), [activeRoute]);
  const badge = getStatusBadgeColors(activeRoute?.status || "scheduled");
  const barangayLabel =
    activeRoute?.barangay_name || activeRoute?.barangay?.name || activeRoute?.route_name || "Unassigned";

  const coords = useMemo(() => {
    const lat = Number(
      activeRoute?.barangay?.latitude ??
        activeRoute?.current_truck_location?.latitude ??
        NaN
    );
    const lng = Number(
      activeRoute?.barangay?.longitude ??
        activeRoute?.current_truck_location?.longitude ??
        NaN
    );
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
      return { lat, lng };
    }
    return null;
  }, [activeRoute]);

  const leafletHtml = useMemo(() => {
    if (!coords) return null;
    const safeBarangay = JSON.stringify(barangayLabel);
    const safeStart = JSON.stringify(activeRoute?.start_location || "Start Depot");
    const safeEnd = JSON.stringify(activeRoute?.end_location || "Disposal Destination");
    const startLat = Number(activeRoute?.start_coordinates?.latitude);
    const startLng = Number(activeRoute?.start_coordinates?.longitude);
    const endLat = Number(activeRoute?.end_coordinates?.latitude);
    const endLng = Number(activeRoute?.end_coordinates?.longitude);
    const hasDepot = Number.isFinite(startLat) && Number.isFinite(startLng) && startLat !== 0 && startLng !== 0;
    const hasEnd = Number.isFinite(endLat) && Number.isFinite(endLng) && endLat !== 0 && endLng !== 0;
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: system-ui, -apple-system, sans-serif; }
    .pin { width: 26px; height: 26px; border-radius: 50%; color: #fff; font-weight: 800; font-size: 12px; display: flex; align-items: center; justify-content: center; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.35); }
    .pin-depot { background: #15803D; }
    .pin-brgy { background: #2E7D32; width: 30px; height: 30px; font-size: 13px; }
    .pin-end { background: #1D4ED8; }
    .osrm-pill { position: absolute; bottom: 8px; left: 8px; z-index: 999; background: rgba(255,255,255,0.94); color: #166534; font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 999px; border: 1px solid #BBF7D0; box-shadow: 0 1px 4px rgba(0,0,0,0.12); }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="status" class="osrm-pill">Loading OSRM route...</div>
  <script>
    const brgy = [${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}];
    const depot = ${hasDepot ? `[${startLat.toFixed(6)}, ${startLng.toFixed(6)}]` : "null"};
    const landfill = ${hasEnd ? `[${endLat.toFixed(6)}, ${endLng.toFixed(6)}]` : "null"};
    const map = L.map('map', { zoomControl: true }).setView(brgy, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    const makeIcon = (cls, txt) => L.divIcon({ className: '', html: '<div class="pin ' + cls + '">' + txt + '</div>', iconSize: [28, 28], iconAnchor: [14, 14] });
    const pts = [];
    if (depot) {
      L.marker(depot, { icon: makeIcon('pin-depot', 'D') }).addTo(map).bindPopup('<b>Start:</b> ' + ${safeStart});
      pts.push(depot);
    }
    L.marker(brgy, { icon: makeIcon('pin-brgy', '1') }).addTo(map).bindPopup('<b>Assigned Area:</b> ' + ${safeBarangay}).openPopup();
    pts.push(brgy);
    if (landfill) {
      L.marker(landfill, { icon: makeIcon('pin-end', 'L') }).addTo(map).bindPopup('<b>Destination:</b> ' + ${safeEnd});
      pts.push(landfill);
    }

    if (pts.length >= 2) {
      const osrmCoords = pts.map(p => p[1] + ',' + p[0]).join(';');
      fetch('https://router.project-osrm.org/route/v1/driving/' + osrmCoords + '?overview=full&geometries=geojson')
        .then(r => r.json())
        .then(data => {
          if (data && data.routes && data.routes[0] && data.routes[0].geometry) {
            const latlngs = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
            const line = L.polyline(latlngs, { color: '#16A34A', weight: 5, opacity: 0.9 }).addTo(map);
            map.fitBounds(line.getBounds(), { padding: [26, 26] });
            const km = (data.routes[0].distance / 1000).toFixed(1);
            document.getElementById('status').textContent = 'Leaflet + OSRM Route (' + km + ' km)';
          } else {
            throw new Error('No route');
          }
        })
        .catch(() => {
          const line = L.polyline(pts, { color: '#16A34A', weight: 4, dashArray: '6, 6' }).addTo(map);
          map.fitBounds(line.getBounds(), { padding: [26, 26] });
          document.getElementById('status').textContent = 'Leaflet Route Preview';
        });
    } else {
      document.getElementById('status').textContent = 'Assigned Barangay Location';
    }
  </script>
</body>
</html>`;
  }, [coords, barangayLabel, activeRoute?.start_location, activeRoute?.end_location, activeRoute?.start_coordinates, activeRoute?.end_coordinates]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <TopNotificationBanner
        visible={banner.visible}
        title={banner.title}
        message={banner.message}
        type={banner.type}
        onDismiss={() => setBanner((b) => ({ ...b, visible: false }))}
      />

      <View style={styles.phoneShell}>
        {/* TOP HEADER */}
        <View style={styles.topHeader}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => router.replace("/driver/dashboard" as any)}
            >
              <MaterialCommunityIcons name="arrow-left" size={20} color="#1F2937" />
            </TouchableOpacity>
            <KatokLogo variant="header" />
          </View>
          <View style={styles.truckChip}>
            <MaterialCommunityIcons name="truck-fast-outline" size={14} color="#15803D" />
            <Text style={styles.truckChipText} numberOfLines={1}>
              {assignedTruck ? assignedTruck.truck_number : "No Vehicle"}
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadRouteData(true);
              }}
              colors={["#2E7D32"]}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleBlock}>
            <Text style={styles.pageTitle}>Assigned Collection Route</Text>
            <Text style={styles.pageSubtitle}>
              Synced from Super Admin Collection Scheduling
            </Text>
          </View>

          {loading ? (
            <View style={styles.loaderBox}>
              <ActivityIndicator size="large" color="#2E7D32" />
              <Text style={styles.loaderText}>Loading assigned route...</Text>
            </View>
          ) : !activeRoute ? (
            <View style={styles.emptyCard}>
              <MaterialCommunityIcons name="map-marker-off-outline" size={38} color="#9CA3AF" />
              <Text style={styles.emptyTitle}>No Collection Route Assigned</Text>
              <Text style={styles.emptySub}>
                Wait for Super Admin to assign a barangay collection schedule to your account.
              </Text>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => router.replace("/driver/dashboard" as any)}
              >
                <Text style={styles.secondaryBtnText}>Back to Dashboard</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* MULTIPLE SCHEDULE SWITCHER (only if > 1 assigned schedule) */}
              {schedules.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.schedTabsRow}
                >
                  {schedules.map((sc, idx) => {
                    const active = idx === selectedIdx;
                    return (
                      <TouchableOpacity
                        key={String(sc.id || idx)}
                        style={[styles.schedTab, active && styles.schedTabActive]}
                        onPress={() => setSelectedIdx(idx)}
                      >
                        <Text style={[styles.schedTabText, active && styles.schedTabTextActive]}>
                          {sc.barangay_name || sc.route_name || `Route #${sc.id}`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* ROUTE SUMMARY CARD */}
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.titleIconRow}>
                    <MaterialCommunityIcons name="map-marker-path" size={18} color="#2E7D32" />
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {barangayLabel}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
                  </View>
                </View>

                <View style={styles.metaGrid}>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>SCHEDULE DATE</Text>
                    <Text style={styles.metaVal}>{activeRoute.collection_date || "--"}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>TIME WINDOW</Text>
                    <Text style={styles.metaVal}>
                      {activeRoute.start_time_formatted || activeRoute.start_time || "--"}
                      {activeRoute.estimated_arrival_formatted
                        ? ` – ${activeRoute.estimated_arrival_formatted}`
                        : ""}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>DISTANCE</Text>
                    <Text style={styles.metaVal}>
                      {activeRoute.distance_km != null ? `${activeRoute.distance_km} km` : "--"}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>EST. DURATION</Text>
                    <Text style={styles.metaVal}>
                      {activeRoute.estimated_duration ||
                        (activeRoute.estimated_duration_minutes
                          ? `${activeRoute.estimated_duration_minutes} mins`
                          : "--")}
                    </Text>
                  </View>
                </View>
              </View>

              {/* LEAFLET + OSRM ROUTE MAP (Synced with Super Admin Dispatch) */}
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.titleIconRow}>
                    <MaterialCommunityIcons name="map-outline" size={18} color="#2E7D32" />
                    <Text style={styles.cardTitle}>Assigned Route Map (Leaflet)</Text>
                  </View>
                  {coords && (
                    <Text style={styles.coordChip}>
                      {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                    </Text>
                  )}
                </View>

                {leafletHtml ? (
                  Platform.OS === "web" ? (
                    <View style={styles.mapFrameWrap}>
                      {React.createElement("iframe", {
                        srcDoc: leafletHtml,
                        title: `Leaflet Route Map for ${barangayLabel}`,
                        style: {
                          width: "100%",
                          height: 250,
                          border: 0,
                          borderRadius: 12,
                        },
                      })}
                    </View>
                  ) : (
                    <View style={[styles.mapFrameWrap, { height: 250 }]}>
                      <WebView
                        originWhitelist={["*"]}
                        source={{ html: leafletHtml }}
                        style={{ flex: 1 }}
                        javaScriptEnabled
                        domStorageEnabled
                      />
                    </View>
                  )
                ) : (
                  <View style={styles.nativeMapPlaceholder}>
                    <MaterialCommunityIcons name="map-marker-radius" size={32} color="#2E7D32" />
                    <Text style={styles.nativeMapTitle}>{barangayLabel}</Text>
                    <Text style={styles.nativeMapSub}>
                      Coordinates not yet configured for this barangay.
                    </Text>
                  </View>
                )}
              </View>

              {/* ASSIGNED ROUTE STOPS */}
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.titleIconRow}>
                    <MaterialCommunityIcons name="format-list-checks" size={18} color="#2E7D32" />
                    <Text style={styles.cardTitle}>Assigned Stops ({stops.length})</Text>
                  </View>
                </View>

                <View style={styles.stopsList}>
                  {stops.map((stop, idx) => {
                    const done = stop.status === "completed";
                    return (
                      <View key={`${stop.name}-${idx}`} style={styles.stopRow}>
                        <View style={[styles.stopDot, done ? styles.stopDotDone : styles.stopDotPending]}>
                          {done ? (
                            <MaterialCommunityIcons name="check" size={13} color="#FFFFFF" />
                          ) : (
                            <Text style={styles.stopDotNum}>{idx + 1}</Text>
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.stopName}>
                            {stop.purok ? `${stop.name} — ${stop.purok}` : stop.name}
                          </Text>
                          {stop.arrival_time || stop.estimated_time ? (
                            <Text style={styles.stopMeta}>
                              ETA: {stop.arrival_time || stop.estimated_time}
                            </Text>
                          ) : null}
                        </View>
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: done ? "#DCFCE7" : "#F3F4F6" },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: done ? "#15803D" : "#4B5563" },
                            ]}
                          >
                            {done ? "Completed" : "Scheduled"}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => router.push("/driver/collection" as any)}
                >
                  <MaterialCommunityIcons name="clipboard-check-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Open Active Collection &amp; Record Log</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>

        <DriverHotbar />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Platform.OS === "web" ? "#E8EEE8" : "#F4F8F3",
    alignItems: Platform.OS === "web" ? "center" : "stretch",
  },
  phoneShell: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? 430 : undefined,
    backgroundColor: "#F4F8F3",
    ...(Platform.OS === "web"
      ? {
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.12,
          shadowRadius: 24,
        }
      : {}),
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E5EFE4",
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  truckChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: 130,
  },
  truckChipText: { fontSize: 11.5, fontWeight: "800", color: "#15803D" },
  scroll: { flex: 1 },
  scrollContent: { padding: 14, gap: 12, paddingBottom: 28 },
  titleBlock: { marginBottom: 2 },
  pageTitle: { fontSize: 18, fontWeight: "800", color: "#111827" },
  pageSubtitle: { fontSize: 12, color: "#6B7280", marginTop: 2 },
  loaderBox: { paddingVertical: 56, alignItems: "center", gap: 10 },
  loaderText: { fontSize: 13, color: "#4B5563" },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#E5EFE4",
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  emptySub: { fontSize: 12.5, color: "#6B7280", textAlign: "center", lineHeight: 18 },
  schedTabsRow: { gap: 8, paddingVertical: 2 },
  schedTab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D1D5DB",
  },
  schedTabActive: { backgroundColor: "#166534", borderColor: "#166534" },
  schedTabText: { fontSize: 12, fontWeight: "700", color: "#374151" },
  schedTabTextActive: { color: "#FFFFFF" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E5EFE4",
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleIconRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  cardTitle: { fontSize: 14.5, fontWeight: "800", color: "#111827", flexShrink: 1 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 10.5, fontWeight: "800" },
  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    backgroundColor: "#F8FAF8",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#EEF2EE",
  },
  metaItem: { width: "47%" },
  metaLabel: { fontSize: 9.5, fontWeight: "700", color: "#6B7280", letterSpacing: 0.3 },
  metaVal: { fontSize: 12.5, fontWeight: "800", color: "#111827", marginTop: 2 },
  coordChip: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#4B5563",
    backgroundColor: "#F3F4F6",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  mapFrameWrap: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E5EFE4",
  },
  nativeMapPlaceholder: {
    backgroundColor: "#F0FDF4",
    borderRadius: 12,
    padding: 20,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  nativeMapTitle: { fontSize: 14, fontWeight: "800", color: "#14532D" },
  nativeMapSub: { fontSize: 12, color: "#4B5563", textAlign: "center" },
  stopsList: { gap: 8 },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#EEF2EE",
  },
  stopDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  stopDotDone: { backgroundColor: "#16A34A" },
  stopDotPending: { backgroundColor: "#E5E7EB" },
  stopDotNum: { fontSize: 11, fontWeight: "800", color: "#374151" },
  stopName: { fontSize: 13, fontWeight: "700", color: "#111827" },
  stopMeta: { fontSize: 11, color: "#6B7280", marginTop: 1 },
  primaryBtn: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#2E7D32",
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  secondaryBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2E7D32",
  },
  secondaryBtnText: { fontSize: 12.5, fontWeight: "700", color: "#2E7D32" },
});
