import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { createDocument, fetchEvents } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { DocumentKind, EventSummary } from "../types";
import type { DocumentsStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<DocumentsStackParamList, "CreateDocument">;

const KINDS: DocumentKind[] = ["RULEBOOK", "FAQ", "GUIDELINE", "DESCRIPTION", "WEBSITE_CONTENT", "OPERATIONAL", "OTHER"];

export default function CreateDocumentScreen() {
  const navigation = useNavigation<Nav>();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<DocumentKind>("RULEBOOK");
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [eventId, setEventId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchEvents().then(setEvents).catch(() => {});
  }, []);

  const canSubmit = title.trim().length > 0 && content.trim().length > 0 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const doc = await createDocument({ title: title.trim(), content: content.trim(), kind, event_id: eventId ?? undefined });
      navigation.replace("DocumentDetail", { documentId: doc.id });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create this document");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.label}>Kind</Text>
      <View style={styles.chipRow}>
        {KINDS.map((k) => (
          <Pressable key={k} style={[styles.chip, kind === k && styles.chipActive]} onPress={() => setKind(k)}>
            <Text style={[styles.chipText, kind === k && styles.chipTextActive]}>{k.replace(/_/g, " ")}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Event (optional — leave unset for a department-wide document)</Text>
      <View style={styles.chipRow}>
        {events.map((e) => (
          <Pressable key={e.id} style={[styles.chip, eventId === e.id && styles.chipActive]} onPress={() => setEventId(eventId === e.id ? null : e.id)}>
            <Text style={[styles.chipText, eventId === e.id && styles.chipTextActive]}>{e.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Title</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="e.g. Football Rulebook 2026" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Content</Text>
      <TextInput style={[styles.input, styles.textArea]} value={content} onChangeText={setContent} placeholder="Write the content here…" placeholderTextColor={colors.muted} multiline />

      <Pressable style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]} disabled={!canSubmit} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitButtonText}>Create document</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  textArea: { minHeight: 180, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text },
  chipTextActive: { color: colors.primaryText, fontWeight: "600" },
  submitButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
