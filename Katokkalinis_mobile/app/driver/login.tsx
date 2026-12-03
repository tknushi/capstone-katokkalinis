import AsyncStorage from "@react-native-async-storage/async-storage";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { getBaseApiUrl } from "../../services/api";
import { loginUser } from "../../services/auth";
import { normalizeModuleRole, persistSessionUser } from "../../services/profileStorage";
import { registerDevicePushToken } from "../../services/pushNotification";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const isSmall = SCREEN_WIDTH < 360;

export default function DriverLogin() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showError = (title: string, msg: string) => {
    setErrorMsg(msg);
    if (Platform.OS !== "web") {
      Alert.alert(title, msg);
    }
  };

  const handleLogin = async () => {
    setErrorMsg(null);
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      showError("Login", "Please enter your full name or email.");
      return;
    }

    if (!password) {
      showError("Login", "Please enter your password.");
      return;
    }

    try {
      setLoading(true);

      const result = await loginUser(cleanEmail, password);

      if (!result.success) {
        showError("Login Failed", result.message || "Invalid credentials.");
        return;
      }

      if (!result.user) {
        showError("Login Error", "The server did not return user information.");
        return;
      }

      if (result.user.role !== "driver") {
        showError(
          "Driver Portal Only",
          result.user.role === "resident"
            ? "This account is a Resident account. Please sign in through the Resident login screen."
            : "This mobile portal is for authorized Driver accounts only."
        );
        return;
      }

      const effectiveRole = normalizeModuleRole("driver");
      await persistSessionUser(result.user, result.token || null, effectiveRole);

      if (rememberMe) {
        await AsyncStorage.setItem("rememberMe", "true");
      } else {
        await AsyncStorage.removeItem("rememberMe");
      }

      // Register device push token for driver
      registerDevicePushToken(effectiveRole, result.user.barangay_id || null).catch(() => {});

      router.replace("/driver/dashboard");
    } catch (error: any) {
      console.error("DRIVER LOGIN ERROR:", error);
      const targetUrl = getBaseApiUrl();
      showError(
        "Connection Error",
        `Cannot reach the Laravel server at ${targetUrl}. Please verify the backend server is running.`
      );
    } finally {
      setLoading(false);
    }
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

      {/* Top Back Navigation with Logo */}
      <View style={styles.topNav}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.replace("/welcome")}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="arrow-left" size={22} color="#1E331B" />
        </TouchableOpacity>

        <Image
          source={require("../../assets/images/katok_logo_full.png")}
          style={styles.navLogo}
          resizeMode="contain"
        />

        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Header Icon Badge */}
        <View style={styles.header}>
          <View style={styles.roleIconCircle}>
            <MaterialCommunityIcons
              name="truck-outline"
              size={36}
              color="#2E7D32"
            />
          </View>
          <Text style={styles.title}>Driver Login</Text>
          <Text style={styles.subtitle}>Login to your driver account</Text>
        </View>

        {/* Input Form Fields */}
        <View style={styles.formContainer}>
          {/* Full Name / Email */}
          <View style={styles.inputBox}>
            <MaterialCommunityIcons
              name="account-outline"
              size={20}
              color="#7A8D78"
              style={styles.inputIcon}
            />
            <TextInput
              style={styles.input}
              placeholder="Email or Full Name (e.g. driver@katokkalinis.com)"
              placeholderTextColor="#9AA998"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {/* Password */}
          <View style={styles.inputBox}>
            <MaterialCommunityIcons
              name="lock-outline"
              size={20}
              color="#7A8D78"
              style={styles.inputIcon}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#9AA998"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons
                name={showPassword ? "eye-outline" : "eye-off-outline"}
                size={20}
                color="#7A8D78"
              />
            </TouchableOpacity>
          </View>

          {/* Options Row */}
          <View style={styles.optionsRow}>
            <TouchableOpacity
              style={styles.rememberContainer}
              onPress={() => setRememberMe(!rememberMe)}
              activeOpacity={0.8}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxSelected]}>
                {rememberMe && (
                  <MaterialCommunityIcons
                    name="check"
                    size={13}
                    color="#FFFFFF"
                  />
                )}
              </View>
              <Text style={styles.rememberText}>Remember me</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                showError(
                  "Password Help",
                  "Please contact your Super Admin or dispatch supervisor to reset your driver password."
                )
              }
            >
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </TouchableOpacity>
          </View>



              {errorMsg ? (
                <View style={styles.errorBox}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#B91C1C" />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              ) : null}

              {/* LOGIN BUTTON */}
              <TouchableOpacity
                style={[styles.loginButton, loading && styles.disabledButton]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.88}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.loginText}>Login</Text>
                )}
              </TouchableOpacity>
            </View>

        {/* Title Screen Scenic Landscape & Compactor Truck */}
        <View style={styles.bottomLandscape} pointerEvents="none">
          <Image
            source={require("../../assets/images/forest_hills.png")}
            style={styles.forestGraphic}
            resizeMode="cover"
          />
          <View style={styles.truckWrapper}>
            <Image
              source={require("../../assets/images/compactor_truck.png")}
              style={styles.truckGraphic}
              resizeMode="contain"
            />
          </View>
        </View>
      </ScrollView>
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
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#B91C1C",
  },
  topNav: {
    paddingHorizontal: 18,
    paddingTop: Math.max(44, SCREEN_HEIGHT * 0.055),
    paddingBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 20,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#D2EBD5",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  navLogo: {
    width: 130,
    height: 32,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 20,
  },
  bottomLandscape: {
    width: "100%",
    position: "relative",
    justifyContent: "flex-end",
    alignItems: "center",
    marginTop: 20,
  },
  forestGraphic: {
    width: SCREEN_WIDTH,
    height: Math.min(SCREEN_HEIGHT * 0.20, 170),
    opacity: 0.95,
  },
  truckWrapper: {
    position: "absolute",
    left: SCREEN_WIDTH * 0.08,
    bottom: 20,
    zIndex: 5,
  },
  truckGraphic: {
    width: 110,
    height: 55,
  },
  header: {
    alignItems: "center",
    marginTop: 15,
    marginBottom: 32,
  },
  roleIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#E8F8EE",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: "#C5EBD2",
  },
  title: {
    fontSize: isSmall ? 24 : 28,
    fontWeight: "900",
    color: "#1E331B",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13,
    color: "#688264",
    marginTop: 6,
    fontWeight: "500",
  },
  formContainer: {
    gap: 14,
  },
  inputBox: {
    height: 52,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    borderWidth: 1.2,
    borderColor: "#D6E4D4",
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: "#1E331B",
    fontWeight: "500",
  },
  optionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    marginBottom: 10,
  },
  rememberContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  checkbox: {
    width: 18,
    height: 18,
    borderWidth: 1.5,
    borderColor: "#2E7D32",
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    backgroundColor: "#FFFFFF",
  },
  checkboxSelected: {
    backgroundColor: "#2E7D32",
    borderColor: "#2E7D32",
  },
  rememberText: {
    color: "#5F7558",
    fontSize: 13,
    fontWeight: "500",
  },
  forgotText: {
    color: "#2E7D32",
    fontSize: 13,
    fontWeight: "600",
  },
  loginButton: {
    height: 52,
    backgroundColor: "#2E7D32",
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 10,
    elevation: 3,
    shadowColor: "#2E7D32",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  disabledButton: {
    opacity: 0.65,
  },
  loginText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});