import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { createUser } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { Role } from "../types";
import { colors, spacing, radius } from "../theme";

// RANK order from security.py: a caller who isn't CORE cannot create an
// account at or above their own rank. CORE can create any role.
const RANK: Record<Role, number> = { VOLUNTEER: 0, COORDINATOR: 1, SUPER_COORDINATOR: 2, DEPUTY_CORE: 3, CORE: 4 };
const ALL_ROLES: Role[] = ["VOLUNTEER", "COORDINATOR", "SUPER_COORDINATOR", "DEPUTY_CORE", "CORE"];
const ROLE_LABELS: Record<Role, string> = {
  CORE: "Core",
  DEPUTY_CORE: "Deputy Core",
  SUPER_COORDINATOR: "Super Coordinator",
  COORDINATOR: "Coordinator",
  VOLUNTEER: "Volunteer",
};

export default function CreateUserScreen() {
  const navigation = useNavigation();
  const { user: me } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("VOLUNTEER");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A Deputy Core (rank 3) may only create roles ranked strictly below their
  // own; Core (rank 4) may create any role, including another Core.
  const assignableRoles = me?.role === "CORE" ? ALL_ROLES : ALL_ROLES.filter((r) => RANK[r] < RANK[me?.role ?? "VOLUNTEER"]);

  const canSubmit = name.trim().length > 0 && email.trim().length > 0 && password.length >= 12 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await createUser({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || undefined,
        role,
        password,
      });
      navigation.goBack();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create this account");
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

      <Text style={styles.label}>Full name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Asha Patel" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Email</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="asha@paradox.org"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <Text style={styles.label}>Phone (optional)</Text>
      <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="+91 …" placeholderTextColor={colors.muted} keyboardType="phone-pad" />

      <Text style={styles.label}>Temporary password (min 12 characters)</Text>
      <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="At least 12 characters" placeholderTextColor={colors.muted} secureTextEntry />

      <Text style={styles.label}>Role</Text>
      <View style={styles.roleRow}>
        {assignableRoles.map((r) => (
          <Pressable key={r} style={[styles.roleChip, role === r && styles.roleChipActive]} onPress={() => setRole(r)}>
            <Text style={[styles.roleChipText, role === r && styles.roleChipTextActive]}>{ROLE_LABELS[r]}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]} disabled={!canSubmit} onPress={onSubmit}>
        {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitButtonText}>Create account</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  roleChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  roleChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  roleChipText: { fontSize: 13, color: colors.text },
  roleChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  submitButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});
