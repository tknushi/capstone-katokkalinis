import AsyncStorage from "@react-native-async-storage/async-storage";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import {
  BackHandler,
  Dimensions,
  Image,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const isSmall = SCREEN_WIDTH < 360;

export default function WelcomeScreen() {
  const router = useRouter();

  // Navigation guard: Prevent hardware back button from navigating into authenticated view
  useEffect(() => {
    const onBackPress = () => {
      BackHandler.exitApp();
      return true;
    };
    const subscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => subscription.remove();
  }, []);

  const handleSelectResident = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    await AsyncStorage.setItem("selectedRole", "resident");
    router.push("/login" as any);
  };

  const handleSelectDriver = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    await AsyncStorage.setItem("selectedRole", "driver");
    router.push("/driver/login" as any);
  };

  return (
    <View style={styles.webBackdrop}>
      <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Lush Background Eco-Gradient matching Title Screen */}
      <LinearGradient
        colors={["#FFFFFF", "#F8FDF7", "#EEF8EB", "#DFEED9"]}
        locations={[0, 0.35, 0.7, 1.0]}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Top Header Branding Section */}
      <View style={styles.header}>
        {/* Official Brand Lockup */}
        <Image
          source={require("../assets/images/katok_logo_full.png")}
          style={styles.logoImage}
          resizeMode="contain"
        />

        {/* Badge & Subtitle */}
        <View style={styles.badgePill}>
          <MaterialCommunityIcons name="leaf" size={13} color="#2E7D32" />
          <Text style={styles.badgeText}>SMART CLEANLINESS PLATFORM</Text>
        </View>

        <Text style={styles.title}>Welcome!</Text>
        <Text style={styles.subtitle}>Select your portal to get started</Text>
      </View>

      {/* Main Role Selection Cards */}
      <View style={styles.cardsContainer}>
        {/* CARD 1: I'M A RESIDENT */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.88}
          onPress={handleSelectResident}
        >
          <LinearGradient
            colors={["#FFFFFF", "#F7FCF6"]}
            style={styles.cardGradient}
          >
            <View style={styles.cardHeaderRow}>
              <View style={[styles.iconCircle, { backgroundColor: "#E8F8EE", borderColor: "#C2E8CC" }]}>
                <MaterialCommunityIcons
                  name="home-heart"
                  size={26}
                  color="#2E7D32"
                />
              </View>
              <View style={[styles.pillContainer, { backgroundColor: "#EAF7ED", borderColor: "#C6EBD0" }]}>
                <Text style={[styles.pillText, { color: "#2E7D32" }]}>COMMUNITY PORTAL</Text>
              </View>
            </View>

            <View style={styles.cardBody}>
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTitle}>I&apos;m a Resident</Text>
                <View style={[styles.chevronCircle, { backgroundColor: "#2E7D32" }]}>
                  <MaterialCommunityIcons name="arrow-right" size={16} color="#FFFFFF" />
                </View>
              </View>
              <Text style={styles.cardDescription}>
                View barangay pickup schedules, check waste segregation guidelines, and report sanitation issues.
              </Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>

        {/* CARD 2: I'M A TRUCK DRIVER */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.88}
          onPress={handleSelectDriver}
        >
          <LinearGradient
            colors={["#FFFFFF", "#F7FCF6"]}
            style={styles.cardGradient}
          >
            <View style={styles.cardHeaderRow}>
              <View style={[styles.iconCircle, { backgroundColor: "#EDF7FE", borderColor: "#C2DEFA" }]}>
                <MaterialCommunityIcons
                  name="truck-fast-outline"
                  size={26}
                  color="#1565C0"
                />
              </View>
              <View style={[styles.pillContainer, { backgroundColor: "#EBF3FB", borderColor: "#CCE1F8" }]}>
                <Text style={[styles.pillText, { color: "#1565C0" }]}>WASTE LOGISTICS</Text>
              </View>
            </View>

            <View style={styles.cardBody}>
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTitle}>I&apos;m a Truck Driver</Text>
                <View style={[styles.chevronCircle, { backgroundColor: "#1565C0" }]}>
                  <MaterialCommunityIcons name="arrow-right" size={16} color="#FFFFFF" />
                </View>
              </View>
              <Text style={styles.cardDescription}>
                Access assigned collection schedules, active routes, capacity monitoring, and weight logs.
              </Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Bottom Title Screen Asset: Forest Hills & Driving Compactor Truck */}
      <View style={styles.bottomLandscape} pointerEvents="none">
        <Image
          source={require("../assets/images/forest_hills.png")}
          style={styles.forestGraphic}
          resizeMode="cover"
        />
        <View style={styles.truckWrapper}>
          <Image
            source={require("../assets/images/compactor_truck.png")}
            style={styles.truckGraphic}
            resizeMode="contain"
          />
        </View>
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: Platform.OS === "web" ? "#E8EEE8" : "#FFFFFF",
    alignItems: Platform.OS === "web" ? "center" : "stretch",
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? 430 : undefined,
    backgroundColor: "#FFFFFF",
    justifyContent: "space-between",
    overflow: "hidden",
    ...(Platform.OS === "web"
      ? {
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.12,
          shadowRadius: 24,
        }
      : {}),
  },
  header: {
    alignItems: "center",
    paddingTop: Math.max(50, SCREEN_HEIGHT * 0.07),
    paddingHorizontal: 20,
    zIndex: 10,
  },
  logoImage: {
    width: isSmall ? 180 : 210,
    height: isSmall ? 48 : 56,
    marginBottom: 8,
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(232, 248, 238, 0.9)",
    borderWidth: 1,
    borderColor: "#C5E8CF",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    marginTop: 4,
    marginBottom: 10,
    gap: 5,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#2E7D32",
    letterSpacing: 0.8,
  },
  title: {
    fontSize: isSmall ? 26 : 30,
    fontWeight: "900",
    color: "#1E331B",
    letterSpacing: 0.2,
  },
  subtitle: {
    fontSize: 13,
    color: "#5C7558",
    marginTop: 4,
    fontWeight: "600",
    textAlign: "center",
  },
  cardsContainer: {
    paddingHorizontal: 20,
    gap: 16,
    zIndex: 20,
    marginTop: -10,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#D2EBD5",
    shadowColor: "#1B431D",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 4,
    overflow: "hidden",
  },
  cardGradient: {
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
  },
  pillContainer: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  cardBody: {
    width: "100%",
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 5,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#1E331B",
    letterSpacing: 0.2,
  },
  chevronCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  cardDescription: {
    fontSize: 12,
    color: "#577154",
    lineHeight: 17,
    fontWeight: "500",
  },
  bottomLandscape: {
    width: "100%",
    position: "relative",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  forestGraphic: {
    width: SCREEN_WIDTH,
    height: Math.min(SCREEN_HEIGHT * 0.23, 200),
    opacity: 0.95,
  },
  truckWrapper: {
    position: "absolute",
    left: SCREEN_WIDTH * 0.08,
    bottom: 22,
    zIndex: 5,
  },
  truckGraphic: {
    width: 125,
    height: 62,
  },
});
