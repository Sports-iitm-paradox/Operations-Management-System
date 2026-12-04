import React, { useCallback, useState } from "react";
import { View, Text, FlatList, StyleSheet, Pressable, RefreshControl, ActivityIndicator } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchMyDuties, acknowledgeDuty, checkInDuty, checkOutDuty } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { Duty } from "../types";
import { colors, spacing, radius, statusColors } from "../theme";

function StatusPill({ status }: { status: string }) {
  const c = statusColors[status] ?? { fg: colors.muted, bg: "#EEF0F2" };
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.pillText, { color: c.fg }]}>{status.replace(/_/g, " ")}</Text>
    </View>
  );
}

function DutyCard({ duty, onAction }: { duty: Duty; onAction: (duty: Duty, action: "ack" | "in" | "out") => void }) {
  const [busy, setBusy] = useState(false);

  const run = async (action: "ack" | "in" | "out") => {
    setBusy(true);
    try {
      await onAction(duty, action);
    } finally {
      setBusy(false);
    }
  };

  const start = parseISO(duty.starts_at);
  const end = parseISO(duty.ends_at);

  let primaryAction: { label: string; action: "ack" | "in" | "out" } | null = null;
  if (duty.status === "ASSIGNED") primaryAction = { label: "Acknowledge", action: "ack" };
  else if (duty.status === "ACKNOWLEDGED") primaryAction = { label: "Check in", action: "in" };
  else if (duty.status === "CHECKED_IN") primaryAction = { label: "Check out", action: "out" };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.eventName}>{duty.event_name ?? "Event"}</Text>
        <StatusPill status={duty.status} />
      </View>
      <Text style={styles.stage}>{duty.stage ?? ""} · {duty.kind}</Text>
      <Text style={styles.time}>
        {format(start, "EEE d MMM, h:mm a")} – {format(end, "h:mm a")}
      </Text>
      {duty.status === "ASSIGNED" && (
        <Text style={styles.hint}>Check-in opens 60 minutes before this duty starts.</Text>
      )}
      {primaryAction && (
        <Pressable
          style={[styles.actionButton, busy && styles.actionButtonDisabled]}
          disabled={busy}
          onPress={() => run(primaryAction!.action)}
        >
          {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.actionText}>{primaryAction.label}</Text>}
        </Pressable>
      )}
    </View>
  );
}

export default function DutiesScreen() {
  const { user, logout } = useAuth();
  const [duties, setDuties] = useState<Duty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchMyDuties();
      setDuties(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load your duties");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const onAction = async (duty: Duty, action: "ack" | "in" | "out") => {
    try {
      if (action === "ack") await acknowledgeDuty(duty.id);
      if (action === "in") await checkInDuty(duty.id);
      if (action === "out") await checkOutDuty(duty.id);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Action failed");
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>My Duties</Text>
          {user && <Text style={styles.headerSubtitle}>{user.name}</Text>}
        </View>
        <Pressable onPress={logout}>
          <Text style={styles.logout}>Sign out</Text>
        </Pressable>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : duties.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No duties assigned to you yet.</Text>
        </View>
      ) : (
        <FlatList
          data={duties}
          keyExtractor={(d) => d.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => <DutyCard duty={item} onAction={onAction} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
  headerSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  logout: { color: colors.primary, fontSize: 14, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  eventName: { fontSize: 16, fontWeight: "700", color: colors.text, flex: 1, marginRight: spacing.sm },
  stage: { fontSize: 13, color: colors.muted, marginTop: spacing.xs },
  time: { fontSize: 14, color: colors.text, marginTop: spacing.xs },
  hint: { fontSize: 12, color: colors.muted, marginTop: spacing.sm, fontStyle: "italic" },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  pillText: { fontSize: 11, fontWeight: "700" },
  actionButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    alignItems: "center",
    marginTop: spacing.md,
  },
  actionButtonDisabled: { opacity: 0.6 },
  actionText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
