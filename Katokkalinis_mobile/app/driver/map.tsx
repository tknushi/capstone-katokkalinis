import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DriverHotbar from "../../components/DriverHotbar";
import KatokLogo from "../../components/KatokLogo";
import TopNotificationBanner from "../../components/TopNotificationBanner";
import { getStoredAuthToken } from "../../services/api";
import {
  AssignedTruckInfo,
  getDriverAssignedSchedules,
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
    type: "info" | "success" | "warning" | "error";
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
          getDriverAssignedSchedules(),
        ]);

        if ((schedRes as any)?.status === 401) {
          router.replace("/driver/login" as any);
          return;
        }

        setAssignedTruck(truck || null);
        const list = Array.isArray(schedRes?.schedules)
          ? schedRes.schedules
          : Array.isArray(schedRes?.routes)
          ? schedRes.routes
          : [];
        setSchedules(list);
        setSelectedIdx((prev) => (prev < list.length ? prev : 0));
      } catch {
        setBanner({
          visible: true,
          title: "Connection Error",
          message: "Unable to load assigned routes from server.",
          type: "error",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router]
  );

  useFocusEffect(
    useCallback(() => {
      loadRouteData(false);
    }, [loadRouteData])
  );

  const activeRoute = schedules[selectedIdx] || null;
  const stops = useMemo(() => normalizeStops(activeRoute), [activeRoute]);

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

  const osmEmbedUrl = useMemo(() => {
    if (!coords) return null;
    const d = 0.012;
    const bbox = `${(coords.lng - d).toFixed(6)},${(coords.lat - d).toFixed(6)},${(coords.lng + d).toFixed(6)},${(coords.lat + d).toFixed(6)}`;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
  }, [coords]);

  const handleOpenExternalMaps = async () => {
    if (!coords) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
    try {
      await Linking.openURL(url);
    } catch {
      setBanner({
        visible: true,
        title: "Unable to Open Maps",
        message: "Could not launch external maps application.",
        type: "warning",
      });
    }
  };

  const badge = getStatusBadgeColors(activeRoute?.status || "scheduled");
  const barangayLabel =
    activeRoute?.barangay_name || activeRoute?.barangay?.name || activeRoute?.route_name || "Unassigned";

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

              {/* ROUTE MAP PREVIEW */}
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.titleIconRow}>
                    <MaterialCommunityIcons name="map-outline" size={18} color="#2E7D32" />
                    <Text style={styles.cardTitle}>Collection Location Map</Text>
                  </View>
                  {coords && (
                    <Text style={styles.coordChip}>
                      {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                    </Text>
                  )}
                </View>

                {Platform.OS === "web" && osmEmbedUrl ? (
                  <View style={styles.mapFrameWrap}>
                    {React.createElement("iframe", {
                      src: osmEmbedUrl,
                      title: `Map for ${barangayLabel}`,
                      style: {
                        width: "100%",
                        height: 220,
                        border: 0,
                        borderRadius: 12,
                      },
                      loading: "lazy",
                    })}
                  </View>
                ) : (
                  <View style={styles.nativeMapPlaceholder}>
                    <MaterialCommunityIcons name="map-marker-radius" size={32} color="#2E7D32" />
                    <Text style={styles.nativeMapTitle}>{barangayLabel}</Text>
                    <Text style={styles.nativeMapSub}>
                      {coords
                        ? `Coordinates: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                        : "Coordinates not yet configured for this barangay."}
                    </Text>
                  </View>
                )}

                {coords && (
                  <TouchableOpacity style={styles.openMapsBtn} onPress={handleOpenExternalMaps}>
                    <MaterialCommunityIcons name="directions" size={17} color="#15803D" />
                    <Text style={styles.openMapsBtnText}>Open Turn-by-Turn Navigation</Text>
                  </TouchableOpacity>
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

        <DriverHotbar active="route" />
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
  openMapsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingVertical: 10,
    borderRadius: 10,
  },
  openMapsBtnText: { fontSize: 12.5, fontWeight: "800", color: "#15803D" },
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
