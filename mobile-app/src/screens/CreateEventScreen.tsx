import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { createEvent } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { ManagementStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<ManagementStackParamList, "CreateEvent">;

export default function CreateEventScreen() {
  const navigation = useNavigation<Nav>();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [meetUrl, setMeetUrl] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = code.trim().length > 0 && name.trim().length > 0 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const event = await createEvent({
        code: code.trim(),
        name: name.trim(),
        department: department.trim() || undefined,
        meet_url: meetUrl.trim() || undefined,
        stream_url: streamUrl.trim() || undefined,
      });
      navigation.replace("EventDetail", { eventId: event.id });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create this event");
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

      <Text style={styles.label}>Event code</Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={setCode}
        placeholder="e.g. FOOTBALL26"
        placeholderTextColor={colors.muted}
        autoCapitalize="characters"
        maxLength={40}
      />

      <Text style={styles.label}>Name</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="e.g. Football Championship"
        placeholderTextColor={colors.muted}
      />

      <Text style={styles.label}>Department (optional)</Text>
      <TextInput
        style={styles.input}
        value={department}
        onChangeText={setDepartment}
        placeholder="e.g. Outdoor Sports"
        placeholderTextColor={colors.muted}
      />

      <Text style={styles.label}>Meeting link (optional)</Text>
      <TextInput
        style={styles.input}
        value={meetUrl}
        onChangeText={setMeetUrl}
        placeholder="https://…"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
      />

      <Text style={styles.label}>Stream link (optional)</Text>
      <TextInput
        style={styles.input}
        value={streamUrl}
        onChangeText={setStreamUrl}
        placeholder="https://…"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
      />

      <Pressable style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]} disabled={!canSubmit} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitButtonText}>Create event</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  submitButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
