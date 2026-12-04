import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput, Alert } from "react-native";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { format, parseISO } from "date-fns";
import { fetchEvent, fetchEventSessions, createSession, transitionEvent, fetchReadiness, completeMilestone } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { EventSession, EventStatus, EventSummary, Readiness, MilestoneKind } from "../types";
import type { ManagementStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type DetailRoute = RouteProp<ManagementStackParamList, "EventDetail">;
type Nav = NativeStackNavigationProp<ManagementStackParamList, "EventDetail">;

// Mirrors services.py EVENT_FLOW exactly — each status allows exactly one
// forward transition, so this is safe to hardcode (unlike issue statuses,
// the backend doesn't return an `allowed` list for events).
const EVENT_FLOW: Record<EventStatus, EventStatus | null> = {
  DRAFT: "PUBLISHED",
  PUBLISHED: "ACTIVE",
  ACTIVE: "COMPLETED",
  COMPLETED: "ARCHIVED",
  ARCHIVED: null,
};

const TRANSITION_LABEL: Record<EventStatus, string> = {
  DRAFT: "",
  PUBLISHED: "Publish event",
  ACTIVE: "Mark active",
  COMPLETED: "Mark completed",
  ARCHIVED: "Archive event",
};

export default function EventDetailScreen() {
  const { params } = useRoute<DetailRoute>();
  const navigation = useNavigation<Nav>();
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [sessions, setSessions] = useState<EventSession[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline "add session" form
  const [showAddSession, setShowAddSession] = useState(false);
  const [stage, setStage] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  const load = useCallback(async () => {
    try {
      const [e, s, r] = await Promise.all([fetchEvent(params.eventId), fetchEventSessions(params.eventId), fetchReadiness(params.eventId)]);
      setEvent(e);
      setSessions(s);
      setReadiness(r);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this event");
    } finally {
      setLoading(false);
    }
  }, [params.eventId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onTransition = async () => {
    if (!event) return;
    const next = EVENT_FLOW[event.status];
    if (!next) return;
    setBusy(true);
    try {
      await transitionEvent(event.id, next);
      await load();
    } catch (e) {
      Alert.alert("Could not update", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onCompleteMilestone = async (kind: MilestoneKind) => {
    setBusy(true);
    try {
      const r = await completeMilestone(params.eventId, kind);
      setReadiness(r);
    } catch (e) {
      Alert.alert("Could not update", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onAddSession = async () => {
    if (!stage.trim() || !startsAt.trim() || !endsAt.trim()) {
      Alert.alert("Missing details", "Enter a stage name and both start and end times.");
      return;
    }
    setBusy(true);
    try {
      const startIso = new Date(startsAt).toISOString();
      const endIso = new Date(endsAt).toISOString();
      await createSession(params.eventId, { stage: stage.trim(), starts_at: startIso, ends_at: endIso });
      setStage("");
      setStartsAt("");
      setEndsAt("");
      setShowAddSession(false);
      await load();
    } catch (e) {
      Alert.alert("Could not add session", e instanceof ApiError ? e.message : "Check the dates and try again");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !event) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const nextStatus = EVENT_FLOW[event.status];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.code}>{event.code}</Text>
      <Text style={styles.name}>{event.name}</Text>
      {event.department && <Text style={styles.department}>{event.department}</Text>}
      <View style={styles.statusBadge}>
        <Text style={styles.statusBadgeText}>{event.status}</Text>
      </View>

      {nextStatus && (
        <Pressable style={[styles.transitionButton, busy && styles.transitionButtonDisabled]} disabled={busy} onPress={onTransition}>
          {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.transitionButtonText}>{TRANSITION_LABEL[nextStatus]}</Text>}
        </Pressable>
      )}

      {readiness && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>Readiness</Text>
            <Text style={[styles.readinessScore, readiness.score < 50 && styles.readinessScoreLow]}>{readiness.score}%</Text>
          </View>
          <View style={styles.milestoneGrid}>
            {readiness.milestones.map((m) => (
              <Pressable
                key={m.kind}
                style={[styles.milestoneChip, m.completed && styles.milestoneChipDone]}
                disabled={busy || m.completed}
                onPress={() => onCompleteMilestone(m.kind)}
              >
                <Text style={[styles.milestoneChipText, m.completed && styles.milestoneChipTextDone]}>
                  {m.completed ? "✓ " : ""}{m.kind.replace(/_/g, " ")}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <View style={styles.quickLinksRow}>
        <Pressable style={styles.quickLink} onPress={() => navigation.navigate("Registration", { eventId: params.eventId })}>
          <Text style={styles.quickLinkText}>Registration & winners →</Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionLabel}>Sessions</Text>
        <Pressable onPress={() => setShowAddSession((v) => !v)}>
          <Text style={styles.addLink}>{showAddSession ? "Cancel" : "+ Add session"}</Text>
        </Pressable>
      </View>

      {showAddSession && (
        <View style={styles.addSessionBox}>
          <Text style={styles.fieldLabel}>Stage</Text>
          <TextInput style={styles.input} value={stage} onChangeText={setStage} placeholder="e.g. Quarterfinals" placeholderTextColor={colors.muted} />
          <Text style={styles.fieldLabel}>Starts at</Text>
          <TextInput
            style={styles.input}
            value={startsAt}
            onChangeText={setStartsAt}
            placeholder="2026-12-10 14:00"
            placeholderTextColor={colors.muted}
          />
          <Text style={styles.fieldLabel}>Ends at</Text>
          <TextInput
            style={styles.input}
            value={endsAt}
            onChangeText={setEndsAt}
            placeholder="2026-12-10 16:00"
            placeholderTextColor={colors.muted}
          />
          <Pressable style={[styles.addSessionButton, busy && styles.transitionButtonDisabled]} disabled={busy} onPress={onAddSession}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.transitionButtonText}>Add session</Text>}
          </Pressable>
        </View>
      )}

      {sessions.length === 0 ? (
        <Text style={styles.empty}>No sessions scheduled yet.</Text>
      ) : (
        sessions.map((s) => (
          <Pressable key={s.id} style={styles.sessionCard} onPress={() => navigation.navigate("AssignDuty", { sessionId: s.id, stage: s.stage })}>
            <Text style={styles.sessionStage}>{s.stage}</Text>
            <Text style={styles.sessionTime}>
              {format(parseISO(s.starts_at), "d MMM, h:mm a")} – {format(parseISO(s.ends_at), "h:mm a")}
            </Text>
            <Text style={styles.assignLink}>Manage duty roster →</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  code: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  name: { fontSize: 20, fontWeight: "700", color: colors.text, marginTop: spacing.xs },
  department: { fontSize: 13, color: colors.muted, marginTop: 2 },
  statusBadge: { alignSelf: "flex-start", backgroundColor: "#EEF0F2", borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4, marginTop: spacing.sm },
  statusBadgeText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  transitionButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.lg },
  transitionButtonDisabled: { opacity: 0.6 },
  transitionButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.xl, marginBottom: spacing.sm },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: colors.text },
  addLink: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  readinessScore: { fontSize: 16, fontWeight: "700", color: colors.success },
  readinessScoreLow: { color: colors.critical },
  milestoneGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  milestoneChip: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  milestoneChipDone: { backgroundColor: colors.successBg, borderColor: colors.success },
  milestoneChipText: { fontSize: 11, color: colors.text },
  milestoneChipTextDone: { color: colors.success, fontWeight: "600" },
  quickLinksRow: { marginTop: spacing.lg },
  quickLink: { paddingVertical: spacing.sm },
  quickLinkText: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  addSessionBox: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  fieldLabel: { fontSize: 12, color: colors.muted, marginTop: spacing.sm, marginBottom: spacing.xs },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm + 2, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  addSessionButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.sm + 2, alignItems: "center", marginTop: spacing.md },
  empty: { color: colors.muted, fontSize: 14 },
  sessionCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.sm },
  sessionStage: { fontSize: 15, fontWeight: "700", color: colors.text },
  sessionTime: { fontSize: 13, color: colors.muted, marginTop: spacing.xs },
  assignLink: { fontSize: 12, color: colors.primary, marginTop: spacing.sm, fontWeight: "600" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
