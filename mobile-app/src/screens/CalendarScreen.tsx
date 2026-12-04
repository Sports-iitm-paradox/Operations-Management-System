import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { format, parseISO, startOfDay, addDays } from "date-fns";
import { fetchCalendar } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { CalendarSession } from "../types";
import { colors, spacing, radius } from "../theme";

export default function CalendarScreen() {
  const [dayOffset, setDayOffset] = useState(0);
  const [sessions, setSessions] = useState<CalendarSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const day = useMemo(() => addDays(startOfDay(new Date()), dayOffset), [dayOffset]);

  const load = useCallback(async () => {
    try {
      const start = day.toISOString();
      const end = addDays(day, 1).toISOString();
      const data = await fetchCalendar(start, end);
      setSessions(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the calendar");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [day]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => setDayOffset((d) => d - 1)}>
          <Text style={styles.navArrow}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{format(day, "EEEE, d MMM")}</Text>
        <Pressable onPress={() => setDayOffset((d) => d + 1)}>
          <Text style={styles.navArrow}>›</Text>
        </Pressable>
      </View>
      {dayOffset !== 0 && (
        <Pressable onPress={() => setDayOffset(0)} style={styles.todayButton}>
          <Text style={styles.todayButtonText}>Jump to today</Text>
        </Pressable>
      )}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : sessions.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No sessions scheduled this day.</Text>
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.eventName}>{item.event_name}</Text>
                {item.missing.length > 0 && (
                  <View style={styles.missingBadge}>
                    <Text style={styles.missingBadgeText}>Missing {item.missing.join(", ")}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.stage}>{item.stage}</Text>
              <Text style={styles.time}>
                {format(parseISO(item.starts_at), "h:mm a")} – {format(parseISO(item.ends_at), "h:mm a")}
              </Text>
              {item.staff.length > 0 && (
                <View style={styles.staffRow}>
                  {item.staff.map((s) => (
                    <View key={s.duty_id} style={[styles.staffChip, s.checked_in && styles.staffChipCheckedIn]}>
                      <Text style={styles.staffChipText}>{s.name ?? "Unknown"} · {s.kind}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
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
  headerTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  navArrow: { fontSize: 24, color: colors.primary, paddingHorizontal: spacing.md },
  todayButton: { alignSelf: "center", marginTop: spacing.sm },
  todayButtonText: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  eventName: { fontSize: 15, fontWeight: "700", color: colors.text, flex: 1, marginRight: spacing.sm },
  stage: { fontSize: 13, color: colors.muted, marginTop: spacing.xs },
  time: { fontSize: 14, color: colors.text, marginTop: spacing.xs },
  missingBadge: { backgroundColor: colors.criticalBg, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  missingBadgeText: { color: colors.critical, fontSize: 11, fontWeight: "700" },
  staffRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.sm },
  staffChip: { backgroundColor: "#EEF0F2", borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  staffChipCheckedIn: { backgroundColor: colors.successBg },
  staffChipText: { fontSize: 11, color: colors.text },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
