import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  DriverIssuePhotoAttachment,
  submitDriverIssueReport,
  updateDriverRouteProgress,
} from "../services/driver";

const ISSUE_CATEGORIES = [
  "Vehicle Breakdown",
  "Blocked Road",
  "Overflowing Waste",
  "Missed Stop / Access Issue",
  "Safety Hazard",
  "Other",
];

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const WEB_COMPRESS_THRESHOLD_BYTES = 1.2 * 1024 * 1024; // 1.2 MB

export interface DriverReportIssueModalProps {
  visible: boolean;
  onClose: () => void;
  routeId?: number | null;
  routeName?: string | null;
  barangayId?: number | null;
  barangayName?: string | null;
  locationLabel?: string | null;
  onSubmitted?: (report: any) => void;
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function compressWebImageFile(file: File): Promise<File> {
  if (typeof document === "undefined" || file.size <= WEB_COMPRESS_THRESHOLD_BYTES) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "evidence";
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.78
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export default function DriverReportIssueModal({
  visible,
  onClose,
  routeId,
  routeName,
  barangayId,
  barangayName,
  locationLabel,
  onSubmitted,
}: DriverReportIssueModalProps) {
  const [category, setCategory] = useState<string>(ISSUE_CATEGORIES[0]);
  const [description, setDescription] = useState<string>("");
  const [photo, setPhoto] = useState<DriverIssuePhotoAttachment | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const webCameraInputRef = useRef<any>(null);
  const webGalleryInputRef = useRef<any>(null);

  const nowFormatted = useMemo(() => {
    try {
      return new Date().toLocaleString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      return new Date().toLocaleString();
    }
  }, [visible]);

  const resetAndClose = () => {
    if (submitting) return;
    setErrorMsg(null);
    setPermissionNotice(null);
    onClose();
  };

  const handleWebFilePicked = async (event: any) => {
    const file: File | undefined = event?.target?.files?.[0];
    if (event?.target) {
      event.target.value = "";
    }
    if (!file) return;

    setErrorMsg(null);
    setPermissionNotice(null);

    const mime = String(file.type || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(mime)) {
      setErrorMsg("Unsupported image format. Please choose a JPEG, PNG, or WEBP photo.");
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES * 2) {
      setErrorMsg("Selected image is too large. Please choose a photo under 5 MB.");
      return;
    }

    setProcessingPhoto(true);
    try {
      const processed = await compressWebImageFile(file);
      if (processed.size > MAX_UPLOAD_BYTES) {
        setErrorMsg("Image exceeds the 5 MB upload limit even after compression. Please select a smaller photo.");
        return;
      }
      const previewUri = URL.createObjectURL(processed);
      setPhoto({
        uri: previewUri,
        fileName: processed.name || `evidence_${Date.now()}.jpg`,
        mimeType: processed.type || "image/jpeg",
        fileSize: processed.size,
        webFile: processed,
      });
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleTakePhoto = async () => {
    setErrorMsg(null);
    setPermissionNotice(null);

    if (Platform.OS === "web") {
      webCameraInputRef.current?.click();
      return;
    }

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setPermissionNotice(
          "Camera permission was denied. Enable camera access in your device settings or use Upload from Gallery."
        );
        return;
      }

      setProcessingPhoto(true);
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.7,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      const mime = String(asset.mimeType || "image/jpeg").toLowerCase();
      if (!ALLOWED_MIME_TYPES.includes(mime)) {
        setErrorMsg("Unsupported image format. Only JPEG, PNG, and WEBP images are allowed.");
        return;
      }
      if (asset.fileSize && asset.fileSize > MAX_UPLOAD_BYTES) {
        setErrorMsg("Captured photo exceeds the 5 MB limit. Please retake at lower resolution.");
        return;
      }

      setPhoto({
        uri: asset.uri,
        fileName: asset.fileName || `driver_evidence_${Date.now()}.jpg`,
        mimeType: mime === "image/jpg" ? "image/jpeg" : mime,
        fileSize: asset.fileSize ?? undefined,
      });
    } catch {
      setErrorMsg("Unable to open device camera. Try uploading from gallery instead.");
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handlePickFromGallery = async () => {
    setErrorMsg(null);
    setPermissionNotice(null);

    if (Platform.OS === "web") {
      webGalleryInputRef.current?.click();
      return;
    }

    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setPermissionNotice(
          "Photo gallery permission was denied. Enable gallery access in your device settings to upload an image."
        );
        return;
      }

      setProcessingPhoto(true);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.7,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      const mime = String(asset.mimeType || "image/jpeg").toLowerCase();
      if (!ALLOWED_MIME_TYPES.includes(mime)) {
        setErrorMsg("Unsupported image format. Only JPEG, PNG, and WEBP images are allowed.");
        return;
      }
      if (asset.fileSize && asset.fileSize > MAX_UPLOAD_BYTES) {
        setErrorMsg("Selected image exceeds the 5 MB upload limit. Please select a smaller photo.");
        return;
      }

      setPhoto({
        uri: asset.uri,
        fileName: asset.fileName || `driver_gallery_${Date.now()}.jpg`,
        mimeType: mime === "image/jpg" ? "image/jpeg" : mime,
        fileSize: asset.fileSize ?? undefined,
      });
    } catch {
      setErrorMsg("Unable to open image gallery. Please try again.");
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleRemovePhoto = () => {
    if (Platform.OS === "web" && photo?.uri?.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(photo.uri);
      } catch {}
    }
    setPhoto(null);
    setErrorMsg(null);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMsg(null);
    setPermissionNotice(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setErrorMsg("Please enter a description of the issue before submitting.");
      return;
    }

    if (!barangayId && !barangayName && !routeId) {
      setErrorMsg("No assigned barangay or route is available to link this report.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitDriverIssueReport({
        title: `Driver Issue: ${category}`,
        category,
        description: trimmedDesc,
        collection_route_id: routeId ?? undefined,
        barangay_id: barangayId ?? undefined,
        barangay_name: barangayName ?? undefined,
        location: locationLabel || barangayName || undefined,
        photo,
      });

      if (!res.success) {
        setErrorMsg(res.message || "Failed to submit issue report. Please try again.");
        return;
      }

      // Sync operational route alert in parallel when an active route exists (non-blocking)
      if (routeId) {
        updateDriverRouteProgress(Number(routeId), {
          action: "report_issue",
          issue_type: category,
          issue_description: trimmedDesc,
        }).catch(() => {});
      }

      handleRemovePhoto();
      setDescription("");
      setCategory(ISSUE_CATEGORIES[0]);
      onSubmitted?.(res.report);
      onClose();
    } catch {
      setErrorMsg("Network error while uploading report. Your form is preserved — please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={resetAndClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Hidden Web File Inputs for Camera Capture & File Picker */}
          {Platform.OS === "web"
            ? React.createElement("input", {
                ref: webCameraInputRef,
                type: "file",
                accept: "image/jpeg,image/png,image/webp",
                capture: "environment",
                onChange: handleWebFilePicked,
                style: { display: "none" },
              })
            : null}
          {Platform.OS === "web"
            ? React.createElement("input", {
                ref: webGalleryInputRef,
                type: "file",
                accept: "image/jpeg,image/png,image/webp",
                onChange: handleWebFilePicked,
                style: { display: "none" },
              })
            : null}

          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <MaterialCommunityIcons name="alert-circle-outline" size={20} color="#DC2626" />
              <Text style={styles.title}>Report Operational Issue</Text>
            </View>
            <TouchableOpacity
              onPress={resetAndClose}
              disabled={submitting}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={20} color="#4B5563" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 500 }} showsVerticalScrollIndicator={false}>
            {/* Context Metadata: Route, Barangay, Date & Time */}
            <View style={styles.contextBox}>
              <View style={styles.contextRow}>
                <MaterialCommunityIcons name="map-marker-outline" size={14} color="#15803D" />
                <Text style={styles.contextText} numberOfLines={1}>
                  Location: <Text style={styles.contextBold}>{locationLabel || barangayName || "Unassigned"}</Text>
                </Text>
              </View>
              {routeName ? (
                <View style={styles.contextRow}>
                  <MaterialCommunityIcons name="map-marker-path" size={14} color="#15803D" />
                  <Text style={styles.contextText} numberOfLines={1}>
                    Route: <Text style={styles.contextBold}>{routeName}</Text>
                  </Text>
                </View>
              ) : null}
              <View style={styles.contextRow}>
                <MaterialCommunityIcons name="clock-outline" size={14} color="#15803D" />
                <Text style={styles.contextText}>
                  Timestamp: <Text style={styles.contextBold}>{nowFormatted}</Text>
                </Text>
              </View>
            </View>

            {/* Category Selector */}
            <Text style={styles.fieldLabel}>Report Category</Text>
            <View style={styles.chipWrap}>
              {ISSUE_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                    disabled={submitting}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Description */}
            <Text style={styles.fieldLabel}>Issue Description *</Text>
            <TextInput
              style={styles.textArea}
              multiline
              numberOfLines={3}
              value={description}
              onChangeText={(t) => {
                setDescription(t);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Describe the issue clearly (e.g., road blockage, overflowing bin, truck mechanical issue)..."
              placeholderTextColor="#9CA3AF"
              editable={!submitting}
            />

            {/* Photo Evidence Section */}
            <View style={styles.photoHeaderRow}>
              <Text style={styles.fieldLabel}>Photo Evidence (Optional, max 5 MB)</Text>
              {photo ? (
                <Text style={styles.photoAttachedTag}>Attached</Text>
              ) : null}
            </View>

            {permissionNotice ? (
              <View style={styles.warnBox}>
                <MaterialCommunityIcons name="shield-alert-outline" size={16} color="#B45309" />
                <Text style={styles.warnText}>{permissionNotice}</Text>
              </View>
            ) : null}

            {processingPhoto ? (
              <View style={styles.photoLoadingBox}>
                <ActivityIndicator size="small" color="#2E7D32" />
                <Text style={styles.photoLoadingText}>Preparing image...</Text>
              </View>
            ) : photo ? (
              <View style={styles.previewCard}>
                <Image source={{ uri: photo.uri }} style={styles.previewImage} resizeMode="cover" />
                <View style={styles.previewFooter}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.previewFileName} numberOfLines={1}>
                      {photo.fileName}
                    </Text>
                    {photo.fileSize ? (
                      <Text style={styles.previewFileSize}>{formatFileSize(photo.fileSize)}</Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    style={styles.previewActionBtn}
                    onPress={handleTakePhoto}
                    disabled={submitting}
                  >
                    <MaterialCommunityIcons name="camera-retake-outline" size={15} color="#15803D" />
                    <Text style={styles.previewActionText}>Retake</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.previewActionBtn, styles.previewRemoveBtn]}
                    onPress={handleRemovePhoto}
                    disabled={submitting}
                  >
                    <MaterialCommunityIcons name="trash-can-outline" size={15} color="#DC2626" />
                    <Text style={[styles.previewActionText, { color: "#DC2626" }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.photoButtonsRow}>
                <TouchableOpacity
                  style={styles.photoActionBtn}
                  onPress={handleTakePhoto}
                  disabled={submitting}
                >
                  <MaterialCommunityIcons name="camera-outline" size={20} color="#15803D" />
                  <Text style={styles.photoActionTitle}>Take Photo</Text>
                  <Text style={styles.photoActionSub}>
                    {Platform.OS === "web" ? "Camera / File" : "Device Camera"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.photoActionBtn}
                  onPress={handlePickFromGallery}
                  disabled={submitting}
                >
                  <MaterialCommunityIcons name="image-multiple-outline" size={20} color="#1D4ED8" />
                  <Text style={[styles.photoActionTitle, { color: "#1D4ED8" }]}>Upload from Gallery</Text>
                  <Text style={styles.photoActionSub}>JPEG, PNG, WEBP</Text>
                </TouchableOpacity>
              </View>
            )}

            {errorMsg ? (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#B91C1C" />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* Submit & Cancel */}
            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={submitting || processingPhoto}
            >
              {submitting ? (
                <View style={styles.submittingRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.submitBtnText}>Submitting Report...</Text>
                </View>
              ) : (
                <Text style={styles.submitBtnText}>Submit Issue Report</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={resetAndClose} disabled={submitting}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(17, 24, 39, 0.52)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  headerTitleWrap: { flexDirection: "row", alignItems: "center", gap: 7 },
  title: { fontSize: 15.5, fontWeight: "800", color: "#111827" },
  contextBox: {
    backgroundColor: "#F0FDF4",
    borderRadius: 10,
    padding: 9,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    gap: 4,
    marginBottom: 10,
  },
  contextRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  contextText: { fontSize: 11.5, color: "#374151", flex: 1 },
  contextBold: { fontWeight: "800", color: "#14532D" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: "#374151", marginBottom: 6, marginTop: 6 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  chipActive: { backgroundColor: "#FEF2F2", borderColor: "#FCA5A5" },
  chipText: { fontSize: 11, fontWeight: "700", color: "#4B5563" },
  chipTextActive: { color: "#B91C1C" },
  textArea: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: "#111827",
    minHeight: 74,
    textAlignVertical: "top",
    marginBottom: 6,
  },
  photoHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  photoAttachedTag: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#15803D",
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  photoButtonsRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  photoActionBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAF8",
    borderWidth: 1.2,
    borderStyle: "dashed",
    borderColor: "#BBF7D0",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 3,
  },
  photoActionTitle: { fontSize: 12, fontWeight: "800", color: "#15803D" },
  photoActionSub: { fontSize: 10, color: "#6B7280" },
  photoLoadingBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    backgroundColor: "#F9FAFB",
    borderRadius: 12,
    marginBottom: 8,
  },
  photoLoadingText: { fontSize: 12, color: "#4B5563", fontWeight: "600" },
  previewCard: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    backgroundColor: "#F9FAFB",
    marginBottom: 8,
  },
  previewImage: { width: "100%", height: 150, backgroundColor: "#E5E7EB" },
  previewFooter: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    gap: 6,
    backgroundColor: "#FFFFFF",
  },
  previewFileName: { fontSize: 11.5, fontWeight: "700", color: "#111827" },
  previewFileSize: { fontSize: 10, color: "#6B7280" },
  previewActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  previewRemoveBtn: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  previewActionText: { fontSize: 11, fontWeight: "700", color: "#15803D" },
  warnBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 10,
    padding: 9,
    marginBottom: 8,
  },
  warnText: { flex: 1, fontSize: 11.5, color: "#92400E", fontWeight: "600" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    padding: 9,
    marginTop: 4,
    marginBottom: 8,
  },
  errorText: { flex: 1, fontSize: 11.5, color: "#B91C1C", fontWeight: "600" },
  submitBtn: {
    backgroundColor: "#DC2626",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submittingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  submitBtnText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "800" },
  cancelBtn: {
    marginTop: 8,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    alignItems: "center",
  },
  cancelBtnText: { fontSize: 13, fontWeight: "700", color: "#374151" },
});
