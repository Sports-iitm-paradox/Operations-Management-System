import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import type { MoreStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<MoreStackParamList, "MoreMenu">;

const MANAGEMENT_ROLES = new Set(["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"]);

export default function MoreMenuScreen() {
  const navigation = useNavigation<Nav>();
  const { user, logout } = useAuth();
  const canManage = !!user && MANAGEMENT_ROLES.has(user.role);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>More</Text>
        {user && <Text style={styles.headerSubtitle}>{user.name} · {user.role.replace(/_/g, " ")}</Text>}
      </View>

      <View style={styles.menu}>
        <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Notifications")}>
          <Text style={styles.menuItemText}>Notifications</Text>
          <Text style={styles.menuItemArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Documents")}>
          <Text style={styles.menuItemText}>Documents</Text>
          <Text style={styles.menuItemArrow}>›</Text>
        </Pressable>
        {canManage && (
          <>
            <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Events")}>
              <Text style={styles.menuItemText}>Events</Text>
              <Text style={styles.menuItemArrow}>›</Text>
            </Pressable>
            <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Calendar")}>
              <Text style={styles.menuItemText}>Calendar</Text>
              <Text style={styles.menuItemArrow}>›</Text>
            </Pressable>
            <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Verticals")}>
              <Text style={styles.menuItemText}>Verticals</Text>
              <Text style={styles.menuItemArrow}>›</Text>
            </Pressable>
            <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Team")}>
              <Text style={styles.menuItemText}>Team</Text>
              <Text style={styles.menuItemArrow}>›</Text>
            </Pressable>
            <Pressable style={styles.menuItem} onPress={() => navigation.navigate("Audit")}>
              <Text style={styles.menuItemText}>Audit log</Text>
              <Text style={styles.menuItemArrow}>›</Text>
            </Pressable>
          </>
        )}
      </View>

      <Pressable style={styles.logoutButton} onPress={logout}>
        <Text style={styles.logoutButtonText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
  headerSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  menu: { margin: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  menuItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  menuItemText: { fontSize: 15, color: colors.text },
  menuItemArrow: { fontSize: 18, color: colors.muted },
  logoutButton: { marginHorizontal: spacing.lg, marginTop: spacing.lg, borderWidth: 1, borderColor: colors.critical, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center" },
  logoutButtonText: { color: colors.critical, fontWeight: "600", fontSize: 14 },
});
