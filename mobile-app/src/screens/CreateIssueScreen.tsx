import React, { useEffect, useState } from "react";
import { View, Text, TextInput, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as ImagePicker from "expo-image-picker";
import { fetchEvents, createIssue, uploadIssueAttachment } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { IssuesStackParamList } from "../navigation/RootNavigator";
import type { IssueSeverity } from "../types";
import { colors, spacing, radius, severityColors } from "../theme";

type Nav = NativeStackNavigationProp<IssuesStackParamList, "CreateIssue">;

const SEVERITIES: IssueSeverity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const CATEGORIES = ["Facilities", "Multimedia", "Venue", "Referees", "Equipment", "Guests", "Other"];

export default function CreateIssueScreen() {
  const navigation = useNavigation<Nav>();
  const [events, setEvents] = useState<{ id: string; code: string; name: string }[]>([]);
  const [eventId, setEventId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(CATEGORIES[CATEGORIES.length - 1]);
  const [severity, setSeverity] = useState<IssueSeverity>("MEDIUM");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    fetchEvents()
      .then((list) => {
        setEvents(list);
        if (list.length) setEventId(list[0].id);
      })
      .catch(() => setError("Could not load the list of events"))
      .finally(() => setLoadingEvents(false));
  }, []);

  const onPickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo access to attach an image.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8 });
    if (result.canceled || !result.assets?.[0]) return;
    setPhotoUri(result.assets[0].uri);
    setPhotoName(result.assets[0].fileName ?? `photo-${Date.now()}.jpg`);
  };

  const canSubmit = title.trim().length >= 3 && description.trim().length > 0 && !!eventId && !submitting;

  const onSubmit = async () => {
    if (!canSubmit || !eventId) return;
    setSubmitting(true);
    setError(null);
    try {
      const issue = await createIssue({
        title: title.trim(),
        description: description.trim(),
        event_id: eventId,
        category,
        severity,
      });
      if (photoUri) {
        const resp = await fetch(photoUri);
        const blob = await resp.blob();
        await uploadIssueAttachment(issue.id, blob, photoName ?? "photo.jpg", blob.type || "image/jpeg");
      }
      navigation.replace("IssueDetail", { issueId: issue.id });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not submit this issue");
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

      <Text style={styles.label}>Event</Text>
      {loadingEvents ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {events.map((e) => (
            <Pressable
              key={e.id}
              style={[styles.chip, eventId === e.id && styles.chipActive]}
              onPress={() => setEventId(e.id)}
            >
              <Text style={[styles.chipText, eventId === e.id && styles.chipTextActive]}>{e.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <Text style={styles.label}>Title</Text>
      <TextInput
        style={styles.input}
        value={title}
        onChangeText={setTitle}
        placeholder="Short summary of the problem"
        placeholderTextColor={colors.muted}
      />

      <Text style={styles.label}>Description</Text>
      <TextInput
        style={[styles.input, styles.textArea]}
        value={description}
        onChangeText={setDescription}
        placeholder="What's happening, where, and anything coordinators need to know"
        placeholderTextColor={colors.muted}
        multiline
      />

      <Text style={styles.label}>Category</Text>
      <View style={styles.chipRowWrap}>
        {CATEGORIES.map((c) => (
          <Pressable key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setCategory(c)}>
            <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Severity</Text>
      <View style={styles.chipRowWrap}>
        {SEVERITIES.map((s) => {
          const c = severityColors[s];
          const active = severity === s;
          return (
            <Pressable
              key={s}
              style={[styles.chip, active && { backgroundColor: c.fg, borderColor: c.fg }]}
              onPress={() => setSeverity(s)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{s}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Photo (optional)</Text>
      <Pressable style={styles.photoButton} onPress={onPickPhoto}>
        <Text style={styles.photoButtonText}>{photoUri ? "Change photo" : "Attach a photo"}</Text>
      </Pressable>

      <Pressable style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]} disabled={!canSubmit} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitButtonText}>Submit issue</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  textArea: { minHeight: 100, textAlignVertical: "top" },
  chipRow: { flexDirection: "row" },
  chipRowWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginRight: spacing.xs },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text },
  chipTextActive: { color: colors.primaryText, fontWeight: "600" },
  photoButton: { borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center" },
  photoButtonText: { color: colors.primary, fontWeight: "600", fontSize: 14 },
  submitButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
