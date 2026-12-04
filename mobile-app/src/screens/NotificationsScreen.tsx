import React, { useCallback, useState } from "react";
import { View, Text, FlatList, StyleSheet, Pressable, RefreshControl, ActivityIndicator } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchNotifications, markNotificationRead, markAllNotificationsRead } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { Notification } from "../types";
import { colors, spacing, radius } from "../theme";

export default function NotificationsScreen() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchNotifications();
      setItems(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load notifications");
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

  const onPressItem = async (n: Notification) => {
    if (n.read_at) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
    try {
      await markNotificationRead(n.id);
    } catch {
      load();
    }
  };

  const onMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not mark all as read");
    }
  };

  const unreadCount = items.filter((n) => !n.read_at).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Notifications</Text>
        {unreadCount > 0 && (
          <Pressable onPress={onMarkAllRead}>
            <Text style={styles.markAll}>Mark all read</Text>
          </Pressable>
        )}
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
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>You're all caught up.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => (
            <Pressable style={[styles.card, !item.read_at && styles.cardUnread]} onPress={() => onPressItem(item)}>
              <View style={styles.cardRow}>
                {!item.read_at && <View style={styles.dot} />}
                <Text style={styles.cardTitle}>{item.title}</Text>
              </View>
              {item.body && <Text style={styles.cardBody}>{item.body}</Text>}
              <Text style={styles.cardDate}>{format(parseISO(item.created_at), "d MMM, h:mm a")}</Text>
            </Pressable>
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
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
  markAll: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardUnread: { borderColor: colors.primary },
  cardRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  cardTitle: { fontSize: 15, fontWeight: "600", color: colors.text, flex: 1 },
  cardBody: { fontSize: 13, color: colors.muted, marginTop: spacing.xs },
  cardDate: { fontSize: 11, color: colors.muted, marginTop: spacing.sm },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
