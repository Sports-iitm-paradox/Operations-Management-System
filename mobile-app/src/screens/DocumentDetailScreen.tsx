import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput } from "react-native";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchDocument, updateDocument, fetchDocumentVersions } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { OpsDocument, DocumentVersionEntry } from "../types";
import type { DocumentsStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type DetailRoute = RouteProp<DocumentsStackParamList, "DocumentDetail">;

export default function DocumentDetailScreen() {
  const { params } = useRoute<DetailRoute>();
  const { user } = useAuth();
  const canWrite = !!user && ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"].includes(user.role);
  const [doc, setDoc] = useState<OpsDocument | null>(null);
  const [versions, setVersions] = useState<DocumentVersionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [showVersions, setShowVersions] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, v] = await Promise.all([fetchDocument(params.documentId), fetchDocumentVersions(params.documentId)]);
      setDoc(d);
      setVersions(v);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this document");
    } finally {
      setLoading(false);
    }
  }, [params.documentId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onStartEdit = () => {
    if (!doc) return;
    setEditContent(doc.content);
    setEditing(true);
  };

  const onSaveEdit = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      await updateDocument(doc.id, { content: editContent });
      setEditing(false);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save changes");
    } finally {
      setBusy(false);
    }
  };

  const onPublish = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      await updateDocument(doc.id, { status: doc.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED" });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update status");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !doc) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.title}>{doc.title}</Text>
      <View style={styles.badgeRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{doc.kind.replace(/_/g, " ")}</Text>
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{doc.status}</Text>
        </View>
        <Text style={styles.versionLabel}>v{doc.version}</Text>
      </View>
      <Text style={styles.updated}>Updated {format(parseISO(doc.updated_at), "d MMM, h:mm a")}</Text>

      {editing ? (
        <>
          <TextInput style={styles.editArea} value={editContent} onChangeText={setEditContent} multiline />
          <View style={styles.actionRow}>
            <Pressable style={styles.saveButton} disabled={busy} onPress={onSaveEdit}>
              {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.saveButtonText}>Save</Text>}
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setEditing(false)}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Text style={styles.content}>{doc.content}</Text>
      )}

      {canWrite && !editing && (
        <View style={styles.actionRow}>
          <Pressable style={styles.editButton} onPress={onStartEdit}>
            <Text style={styles.editButtonText}>Edit content</Text>
          </Pressable>
          <Pressable style={styles.publishButton} disabled={busy} onPress={onPublish}>
            <Text style={styles.publishButtonText}>{doc.status === "PUBLISHED" ? "Archive" : "Publish"}</Text>
          </Pressable>
        </View>
      )}

      <Pressable onPress={() => setShowVersions((v) => !v)}>
        <Text style={styles.versionsToggle}>{showVersions ? "Hide version history" : `Version history (${versions.length})`}</Text>
      </Pressable>
      {showVersions &&
        versions.map((v) => (
          <View key={v.id} style={styles.versionRow}>
            <Text style={styles.versionRowLabel}>v{v.version} · {format(parseISO(v.created_at), "d MMM, h:mm a")}</Text>
            <Text style={styles.versionRowContent} numberOfLines={3}>{v.content}</Text>
          </View>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { fontSize: 14, color: colors.text, lineHeight: 20, marginTop: spacing.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  title: { fontSize: 20, fontWeight: "700", color: colors.text, padding: spacing.lg, paddingBottom: 0 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  badge: { backgroundColor: "#EEF0F2", borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  versionLabel: { fontSize: 12, color: colors.muted },
  updated: { fontSize: 12, color: colors.muted, paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  editArea: { margin: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 14, color: colors.text, backgroundColor: colors.surface, minHeight: 200, textAlignVertical: "top" },
  actionRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.md },
  saveButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
  saveButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  cancelButton: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
  cancelButtonText: { color: colors.muted, fontSize: 14 },
  editButton: { borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
  editButtonText: { color: colors.primary, fontWeight: "600", fontSize: 14 },
  publishButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
  publishButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  versionsToggle: { color: colors.primary, fontSize: 13, fontWeight: "600", padding: spacing.lg },
  versionRow: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  versionRowLabel: { fontSize: 12, fontWeight: "700", color: colors.text },
  versionRowContent: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, margin: spacing.lg },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
