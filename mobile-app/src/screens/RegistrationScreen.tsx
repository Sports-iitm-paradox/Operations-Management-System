import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput, Alert } from "react-native";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import {
  fetchTeams, createTeam, fetchParticipants, createParticipant, fetchWinners, createWinner,
} from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { Participant, Team, Winner } from "../types";
import type { ManagementStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type RegRoute = RouteProp<ManagementStackParamList, "Registration">;
type Section = "teams" | "participants" | "winners";

export default function RegistrationScreen() {
  const { params } = useRoute<RegRoute>();
  const { user } = useAuth();
  const canWrite = !!user && ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"].includes(user.role);

  const [section, setSection] = useState<Section>("teams");
  const [teams, setTeams] = useState<Team[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Inline create form state (shared field names, used per section)
  const [showCreate, setShowCreate] = useState(false);
  const [fieldA, setFieldA] = useState(""); // team name / participant name / winner category
  const [fieldB, setFieldB] = useState(""); // winner position

  const load = useCallback(async () => {
    try {
      const [t, p, w] = await Promise.all([
        fetchTeams(params.eventId),
        fetchParticipants(params.eventId),
        fetchWinners(params.eventId),
      ]);
      setTeams(t);
      setParticipants(p);
      setWinners(w);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load registration data");
    } finally {
      setLoading(false);
    }
  }, [params.eventId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const teamName = (id: string | null) => (id ? teams.find((t) => t.id === id)?.name ?? id : null);

  const onCreate = async () => {
    if (!fieldA.trim()) return;
    setBusy(true);
    try {
      if (section === "teams") await createTeam(params.eventId, fieldA.trim());
      if (section === "participants") await createParticipant(params.eventId, { name: fieldA.trim() });
      if (section === "winners") await createWinner(params.eventId, { category: fieldA.trim(), position: fieldB.trim() ? Number(fieldB.trim()) : undefined });
      setFieldA("");
      setFieldB("");
      setShowCreate(false);
      await load();
    } catch (e) {
      Alert.alert("Could not save", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.tabRow}>
        {(["teams", "participants", "winners"] as Section[]).map((s) => (
          <Pressable
            key={s}
            style={[styles.tab, section === s && styles.tabActive]}
            onPress={() => {
              setSection(s);
              setShowCreate(false);
            }}
          >
            <Text style={[styles.tabText, section === s && styles.tabTextActive]}>{s[0].toUpperCase() + s.slice(1)}</Text>
          </Pressable>
        ))}
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {canWrite && (
        <Pressable onPress={() => setShowCreate((v) => !v)}>
          <Text style={styles.addLink}>{showCreate ? "Cancel" : `+ Add ${section === "teams" ? "team" : section === "participants" ? "participant" : "winner"}`}</Text>
        </Pressable>
      )}

      {showCreate && (
        <View style={styles.createBox}>
          <TextInput
            style={styles.input}
            value={fieldA}
            onChangeText={setFieldA}
            placeholder={section === "teams" ? "Team name" : section === "participants" ? "Participant name" : "Category (e.g. 1st place)"}
            placeholderTextColor={colors.muted}
          />
          {section === "winners" && (
            <TextInput style={styles.input} value={fieldB} onChangeText={setFieldB} placeholder="Position (optional)" placeholderTextColor={colors.muted} keyboardType="numeric" />
          )}
          <Pressable style={[styles.createButton, busy && styles.createButtonDisabled]} disabled={busy} onPress={onCreate}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.createButtonText}>Save</Text>}
          </Pressable>
        </View>
      )}

      {section === "teams" &&
        (teams.length === 0 ? (
          <Text style={styles.empty}>No teams registered yet.</Text>
        ) : (
          teams.map((t) => (
            <View key={t.id} style={styles.row}>
              <Text style={styles.rowText}>{t.name}</Text>
            </View>
          ))
        ))}

      {section === "participants" &&
        (participants.length === 0 ? (
          <Text style={styles.empty}>No participants registered yet.</Text>
        ) : (
          participants.map((p) => (
            <View key={p.id} style={styles.row}>
              <Text style={styles.rowText}>{p.name}</Text>
              {teamName(p.team_id) && <Text style={styles.rowMeta}>{teamName(p.team_id)}</Text>}
            </View>
          ))
        ))}

      {section === "winners" &&
        (winners.length === 0 ? (
          <Text style={styles.empty}>No winners recorded yet.</Text>
        ) : (
          winners.map((w) => (
            <View key={w.id} style={styles.row}>
              <Text style={styles.rowText}>{w.category}</Text>
              <Text style={styles.rowMeta}>{teamName(w.team_id) ?? (w.position ? `Position ${w.position}` : "")}</Text>
            </View>
          ))
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  tabRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  tab: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 13, color: colors.text },
  tabTextActive: { color: colors.primaryText, fontWeight: "600" },
  addLink: { color: colors.primary, fontSize: 13, fontWeight: "600", marginBottom: spacing.sm },
  createBox: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.sm, marginBottom: spacing.md },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm + 2, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  createButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.sm + 2, alignItems: "center" },
  createButtonDisabled: { opacity: 0.6 },
  createButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  empty: { color: colors.muted, fontSize: 14 },
  row: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowText: { fontSize: 14, color: colors.text },
  rowMeta: { fontSize: 12, color: colors.muted },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
