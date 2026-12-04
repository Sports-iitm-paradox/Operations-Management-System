import React, { useEffect, useState } from "react";
import { View, Text, TextInput, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { createTask, fetchUsers, fetchVerticals, fetchEvents } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { TaskPriority, User, Vertical, EventSummary } from "../types";
import type { TasksStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, severityColors } from "../theme";

type Nav = NativeStackNavigationProp<TasksStackParamList, "CreateTask">;

const PRIORITIES: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export default function CreateTaskScreen() {
  const navigation = useNavigation<Nav>();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [users, setUsers] = useState<User[]>([]);
  const [verticals, setVerticals] = useState<Vertical[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [verticalId, setVerticalId] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(null);
  const [deadline, setDeadline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchUsers(), fetchVerticals(), fetchEvents()])
      .then(([u, v, e]) => {
        setUsers(u.filter((x) => x.active));
        setVerticals(v);
        setEvents(e);
      })
      .catch(() => setError("Could not load people, verticals, or events"));
  }, []);

  const canSubmit = title.trim().length >= 3 && description.trim().length > 0 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const task = await createTask({
        title: title.trim(),
        description: description.trim(),
        priority,
        assigned_to: assignedTo ?? undefined,
        vertical_id: verticalId ?? undefined,
        event_id: eventId ?? undefined,
        deadline: deadline.trim() ? new Date(deadline.trim()).toISOString() : undefined,
      });
      navigation.replace("TaskDetail", { taskId: task.id });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create this task");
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

      <Text style={styles.label}>Title</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="What needs to be done?" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Description</Text>
      <TextInput style={[styles.input, styles.textArea]} value={description} onChangeText={setDescription} placeholder="Details…" placeholderTextColor={colors.muted} multiline />

      <Text style={styles.label}>Priority</Text>
      <View style={styles.chipRow}>
        {PRIORITIES.map((p) => {
          const c = severityColors[p];
          const active = priority === p;
          return (
            <Pressable key={p} style={[styles.chip, active && { backgroundColor: c.fg, borderColor: c.fg }]} onPress={() => setPriority(p)}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{p}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Assign to (optional)</Text>
      <ScrollView style={styles.pickList} nestedScrollEnabled>
        {users.map((u) => (
          <Pressable key={u.id} style={[styles.pickRow, assignedTo === u.id && styles.pickRowActive]} onPress={() => setAssignedTo(assignedTo === u.id ? null : u.id)}>
            <Text style={styles.pickRowText}>{u.name}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <Text style={styles.label}>Vertical (optional)</Text>
      <View style={styles.chipRow}>
        {verticals.map((v) => (
          <Pressable key={v.id} style={[styles.chip, verticalId === v.id && styles.chipSelectedPlain]} onPress={() => setVerticalId(verticalId === v.id ? null : v.id)}>
            <Text style={styles.chipText}>{v.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Event (optional)</Text>
      <View style={styles.chipRow}>
        {events.map((e) => (
          <Pressable key={e.id} style={[styles.chip, eventId === e.id && styles.chipSelectedPlain]} onPress={() => setEventId(eventId === e.id ? null : e.id)}>
            <Text style={styles.chipText}>{e.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Deadline (optional)</Text>
      <TextInput style={styles.input} value={deadline} onChangeText={setDeadline} placeholder="2026-12-10 18:00" placeholderTextColor={colors.muted} />

      <Pressable style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]} disabled={!canSubmit} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitButtonText}>Create task</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  textArea: { minHeight: 90, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipSelectedPlain: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text },
  chipTextActive: { color: colors.primaryText, fontWeight: "600" },
  pickList: { maxHeight: 160, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  pickRow: { padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  pickRowActive: { backgroundColor: colors.infoBg },
  pickRowText: { fontSize: 14, color: colors.text },
  submitButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
