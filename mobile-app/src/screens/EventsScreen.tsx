import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchEvents } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { EventSummary } from "../types";
import type { ManagementStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<ManagementStackParamList, "EventsList">;

const STATUS_COLORS: Record<string, { fg: string; bg: string }> = {
  DRAFT: { fg: colors.muted, bg: "#EEF0F2" },
  PUBLISHED: { fg: colors.info, bg: colors.infoBg },
  ACTIVE: { fg: colors.success, bg: colors.successBg },
  COMPLETED: { fg: colors.muted, bg: "#EEF0F2" },
  ARCHIVED: { fg: colors.muted, bg: "#EEF0F2" },
};

export default function EventsScreen() {
  const navigation = useNavigation<Nav>();
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchEvents();
      setEvents(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load events");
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

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Events</Text>
        <Pressable style={styles.newButton} onPress={() => navigation.navigate("CreateEvent")}>
          <Text style={styles.newButtonText}>+ New event</Text>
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
      ) : events.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No events yet.</Text>
        </View>
      ) : (
        <FlatList
          data={events}
          keyExtractor={(e) => e.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => {
            const st = STATUS_COLORS[item.status] ?? { fg: colors.muted, bg: "#EEF0F2" };
            return (
              <Pressable style={styles.card} onPress={() => navigation.navigate("EventDetail", { eventId: item.id })}>
                <View style={styles.cardTop}>
                  <Text style={styles.code}>{item.code}</Text>
                  <View style={[styles.badge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.badgeText, { color: st.fg }]}>{item.status}</Text>
                  </View>
                </View>
                <Text style={styles.name}>{item.name}</Text>
                {item.department && <Text style={styles.department}>{item.department}</Text>}
              </Pressable>
            );
          }}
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
  newButton: { backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg },
  newButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  code: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  name: { fontSize: 16, fontWeight: "700", color: colors.text, marginTop: spacing.xs },
  department: { fontSize: 13, color: colors.muted, marginTop: 2 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { fontSize: 11, fontWeight: "700" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
