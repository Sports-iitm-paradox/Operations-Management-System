import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput, Alert, Image } from "react-native";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import * as ImagePicker from "expo-image-picker";
import {
  fetchIssue,
  fetchIssueHistory,
  fetchIssueAttachments,
  transitionIssue,
  uploadIssueAttachment,
  API_BASE_URL,
} from "../api/endpoints";
import { ApiError, getToken } from "../api/client";
import type { Issue, IssueHistoryEntry, IssueStatus } from "../types";
import type { IssuesStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, severityColors, statusColors } from "../theme";

type DetailRoute = RouteProp<IssuesStackParamList, "IssueDetail">;

interface AttachmentMeta {
  id: string;
  filename: string;
  content_type: string;
  size: number;
}

// Backend requires a note for these transitions (festops/services.py `move`).
const NOTE_REQUIRED: IssueStatus[] = ["RESOLUTION_SUBMITTED", "CANCELLED", "REOPENED"];

const ACTION_LABELS: Record<string, string> = {
  TRIAGED: "Mark triaged",
  NEEDS_INFORMATION: "Request more info",
  ASSIGNED: "Mark assigned",
  IN_PROGRESS: "Start work",
  RESOLUTION_SUBMITTED: "Submit resolution",
  VERIFIED: "Verify",
  CLOSED: "Close",
  REOPENED: "Reopen",
  CANCELLED: "Cancel",
};

export default function IssueDetailScreen() {
  const { params } = useRoute<DetailRoute>();
  const [issue, setIssue] = useState<Issue | null>(null);
  const [history, setHistory] = useState<IssueHistoryEntry[]>([]);
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [pendingAction, setPendingAction] = useState<IssueStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authHeader, setAuthHeader] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      const [i, h, a, token] = await Promise.all([
        fetchIssue(params.issueId),
        fetchIssueHistory(params.issueId),
        fetchIssueAttachments(params.issueId),
        getToken(),
      ]);
      setIssue(i);
      setHistory(h);
      setAttachments(a);
      setAuthHeader(token ? `Bearer ${token}` : undefined);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this issue");
    } finally {
      setLoading(false);
    }
  }, [params.issueId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const runTransition = async (to: IssueStatus) => {
    if (NOTE_REQUIRED.includes(to) && !note.trim()) {
      setPendingAction(to);
      return;
    }
    setBusy(true);
    try {
      await transitionIssue(params.issueId, to, note.trim() || undefined);
      setNote("");
      setPendingAction(null);
      await load();
    } catch (e) {
      Alert.alert("Could not update", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onAddPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo access to attach an image to this issue.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8 });
    if (result.canceled || !result.assets?.[0]) return;

    setBusy(true);
    try {
      const asset = result.assets[0];
      const resp = await fetch(asset.uri);
      const blob = await resp.blob();
      const filename = asset.fileName ?? `photo-${Date.now()}.jpg`;
      await uploadIssueAttachment(params.issueId, blob, filename, blob.type || "image/jpeg");
      await load();
    } catch (e) {
      Alert.alert("Upload failed", e instanceof ApiError ? e.message : "Could not upload the photo");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !issue) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const sev = severityColors[issue.severity] ?? { fg: colors.muted, bg: "#EEF0F2" };
  const st = statusColors[issue.status] ?? { fg: colors.muted, bg: "#EEF0F2" };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.ref}>{issue.ref}</Text>
      <Text style={styles.title}>{issue.title}</Text>

      <View style={styles.badgeRow}>
        <View style={[styles.badge, { backgroundColor: sev.bg }]}>
          <Text style={[styles.badgeText, { color: sev.fg }]}>{issue.severity}</Text>
        </View>
        <View style={[styles.badge, { backgroundColor: st.bg }]}>
          <Text style={[styles.badgeText, { color: st.fg }]}>{issue.status.replace(/_/g, " ")}</Text>
        </View>
        <View style={[styles.badge, { backgroundColor: "#EEF0F2" }]}>
          <Text style={[styles.badgeText, { color: colors.muted }]}>{issue.category}</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Description</Text>
      <Text style={styles.description}>{issue.description}</Text>

      <Text style={styles.sectionLabel}>Photos & files</Text>
      <View style={styles.attachmentRow}>
        {attachments.map((a) =>
          a.content_type.startsWith("image/") ? (
            <Image
              key={a.id}
              source={{ uri: `${API_BASE_URL}/attachments/${a.id}`, headers: authHeader ? { Authorization: authHeader } : undefined }}
              style={styles.thumb}
            />
          ) : (
            <View key={a.id} style={styles.fileChip}>
              <Text style={styles.fileChipText} numberOfLines={1}>{a.filename}</Text>
            </View>
          )
        )}
        <Pressable style={styles.addPhotoButton} onPress={onAddPhoto} disabled={busy}>
          <Text style={styles.addPhotoText}>+ Add photo</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionLabel}>Activity</Text>
      {history.map((h) => (
        <View key={h.id} style={styles.historyRow}>
          <Text style={styles.historyStatus}>{h.to_status.replace(/_/g, " ")}</Text>
          {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
          <Text style={styles.historyDate}>{format(parseISO(h.at), "d MMM, h:mm a")}</Text>
        </View>
      ))}

      {issue.allowed.length > 0 && (
        <View style={styles.actionBox}>
          <Text style={styles.sectionLabel}>Update status</Text>
          {pendingAction && (
            <>
              <Text style={styles.noteRequiredHint}>A note is required for this action.</Text>
              <TextInput
                style={styles.noteInput}
                value={note}
                onChangeText={setNote}
                placeholder="Explain what happened…"
                placeholderTextColor={colors.muted}
                multiline
                autoFocus
              />
            </>
          )}
          {!pendingAction && (
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Add a note (optional for most actions)…"
              placeholderTextColor={colors.muted}
              multiline
            />
          )}
          <View style={styles.actionGrid}>
            {issue.allowed.map((status) => (
              <Pressable
                key={status}
                style={[styles.actionButton, busy && styles.actionButtonDisabled]}
                disabled={busy}
                onPress={() => runTransition(status)}
              >
                {busy ? (
                  <ActivityIndicator color={colors.primaryText} />
                ) : (
                  <Text style={styles.actionButtonText}>{ACTION_LABELS[status] ?? status.replace(/_/g, " ")}</Text>
                )}
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  ref: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  title: { fontSize: 20, fontWeight: "700", color: colors.text, marginTop: spacing.xs },
  badgeRow: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.md, flexWrap: "wrap" },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { fontSize: 11, fontWeight: "700" },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.xl, marginBottom: spacing.sm },
  description: { fontSize: 14, color: colors.text, lineHeight: 20 },
  attachmentRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.border },
  fileChip: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: "#EEF0F2", maxWidth: 140 },
  fileChipText: { fontSize: 12, color: colors.text },
  addPhotoButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, justifyContent: "center" },
  addPhotoText: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  historyRow: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  historyStatus: { fontSize: 13, fontWeight: "600", color: colors.text },
  historyNote: { fontSize: 13, color: colors.muted, marginTop: 2 },
  historyDate: { fontSize: 11, color: colors.muted, marginTop: 2 },
  actionBox: { marginTop: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  noteRequiredHint: { fontSize: 12, color: colors.warning, marginBottom: spacing.xs },
  noteInput: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 14, color: colors.text, minHeight: 72, textAlignVertical: "top" },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  actionButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, alignItems: "center" },
  actionButtonDisabled: { opacity: 0.6 },
  actionButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 13 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
