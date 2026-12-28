import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { card, colors } from "../../services/values";

type RepResult = {
  rep_number: number;
  start_frame: number;
  end_frame: number;
  good: boolean;
  issues: string[];
} & ({
  min_elbow: number;
  min_back: number;
  max_back: number;
  min_depth_ratio: number | null;
} | {
  min_hip: number;
  min_knee: number;
  top_hip: number;
  top_knee: number;
});

export type AnalysisSummary = {
  fps: number;
  frame_count: number;
  total_reps: number;
  good_reps: number;
  bad_reps: number;
  reps: RepResult[];
};

type Props = {
  summary: AnalysisSummary;
  onSeek?: (seconds: number) => void;
};

function timestamp(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

export default function FormDetails({ summary, onSeek }: Props) {
  return (
    <View style={styles.resultSection}>
      <View style={styles.scoreRow}>
        <View style={[styles.scoreCard, { borderColor: colors.green }]}>
          <Text style={styles.scoreNumber}>{summary.good_reps}</Text>
          <Text style={styles.scoreLabel}>Good reps</Text>
        </View>
        <View style={[styles.scoreCard, { borderColor: "#E55353" }]}>
          <Text style={styles.scoreNumber}>{summary.bad_reps}</Text>
          <Text style={styles.scoreLabel}>Bad reps</Text>
        </View>
        <View style={[styles.scoreCard, { borderColor: colors.purple }]}>
          <Text style={styles.scoreNumber}>{summary.total_reps}</Text>
          <Text style={styles.scoreLabel}>Total</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Rep breakdown</Text>
      {summary.reps.length === 0 && (
        <Text style={styles.emptyText}>No complete reps were detected in this clip.</Text>
      )}
      {summary.reps.map(rep => {
        const color = rep.good ? colors.green : "#F37676";
        const start = rep.start_frame / summary.fps;
        const duration = (rep.end_frame - rep.start_frame + 1) / summary.fps;
        return (
          <Pressable
            key={rep.rep_number}
            disabled={!onSeek}
            onPress={() => onSeek?.(start)}
            accessibilityRole={onSeek ? "button" : undefined}
            accessibilityHint={onSeek ? "Play this rep" : undefined}
            style={({ pressed }) => [styles.repCard, { borderLeftColor: color, opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={styles.repHeader}>
              <Text style={styles.repTitle}>Rep #{rep.rep_number}</Text>
              <Text style={[styles.repVerdict, { color }]}>{rep.good ? "GOOD" : "BAD"}</Text>
            </View>
            <View style={styles.time}>
              {onSeek && <Ionicons name="play-circle" color="#91D1CF" size={18} />}
              <Text style={styles.timeText}>{timestamp(start)} · {duration.toFixed(1)} s</Text>
            </View>
            {"top_hip" in rep ? (
              <>
                <Text style={styles.repStats}>At top · Hip {rep.top_hip}° · Knee {rep.top_knee}°</Text>
                <Text style={styles.repStats}>Minimum · Hip {rep.min_hip}° · Knee {rep.min_knee}°</Text>
              </>
            ) : (
              <>
                <Text style={styles.repStats}>Min elbow {rep.min_elbow}°  ·  Back {rep.min_back}–{rep.max_back}°</Text>
                {rep.min_depth_ratio != null && (
                  <Text style={styles.repStats}>Min shoulder-to-wrist height · {rep.min_depth_ratio.toFixed(2)}× torso length</Text>
                )}
              </>
            )}
            {rep.issues.map(issue => <Text key={issue} style={styles.repIssue}>• {issue}</Text>)}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionLabel: { color: "white", fontSize: 16, fontWeight: "600", marginBottom: 10 },
  time: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 8 },
  timeText: { color: "#91D1CF", fontSize: 13, fontWeight: "600" },
  resultSection: {
    marginTop: 4,
  },
  scoreRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  scoreCard: {
    flex: 1,
    backgroundColor: card.cardBackgroundColor,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    borderWidth: 1.5,
  },
  scoreNumber: {
    color: "white",
    fontSize: 24,
    fontWeight: "800",
  },
  scoreLabel: {
    color: "#999",
    fontSize: 13,
    marginTop: 4,
    fontWeight: "600",
  },
  emptyText: {
    color: "#888",
    fontSize: 13,
    fontStyle: "italic",
  },
  repCard: {
    backgroundColor: card.cardBackgroundColor,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderLeftWidth: 4,
  },
  repHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  repTitle: {
    color: "white",
    fontSize: 15,
    fontWeight: "700",
  },
  repVerdict: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  repStats: {
    color: "#bbb",
    fontSize: 13,
    marginBottom: 4,
  },
  repIssue: {
    color: "#E0E0E0",
    fontSize: 13,
    marginTop: 2,
  },
});
