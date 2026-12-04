// Shared, minimal design tokens — light theme, readable contrast, no gradients.
export const colors = {
  background: "#F5F6F8",
  surface: "#FFFFFF",
  text: "#101828",
  muted: "#5B6472",
  border: "#E3E6EA",
  primary: "#1D4ED8",
  primaryText: "#FFFFFF",
  success: "#1A7F37",
  successBg: "#E6F4EA",
  warning: "#B45309",
  warningBg: "#FDF1E0",
  critical: "#B42318",
  criticalBg: "#FDECEA",
  info: "#1D4ED8",
  infoBg: "#EAF0FD",
};

export const severityColors: Record<string, { fg: string; bg: string }> = {
  LOW: { fg: colors.success, bg: colors.successBg },
  MEDIUM: { fg: colors.warning, bg: colors.warningBg },
  HIGH: { fg: colors.critical, bg: colors.criticalBg },
  CRITICAL: { fg: colors.critical, bg: colors.criticalBg },
};

export const statusColors: Record<string, { fg: string; bg: string }> = {
  ASSIGNED: { fg: colors.muted, bg: "#EEF0F2" },
  ACKNOWLEDGED: { fg: colors.info, bg: colors.infoBg },
  CHECKED_IN: { fg: colors.success, bg: colors.successBg },
  COMPLETED: { fg: colors.success, bg: colors.successBg },
  CANCELLED: { fg: colors.muted, bg: "#EEF0F2" },
  REPORTED: { fg: colors.warning, bg: colors.warningBg },
  TRIAGED: { fg: colors.info, bg: colors.infoBg },
  NEEDS_INFORMATION: { fg: colors.warning, bg: colors.warningBg },
  IN_PROGRESS: { fg: colors.info, bg: colors.infoBg },
  RESOLUTION_SUBMITTED: { fg: colors.info, bg: colors.infoBg },
  VERIFIED: { fg: colors.success, bg: colors.successBg },
  CLOSED: { fg: colors.muted, bg: "#EEF0F2" },
  REOPENED: { fg: colors.critical, bg: colors.criticalBg },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 6, md: 10, lg: 14 };
