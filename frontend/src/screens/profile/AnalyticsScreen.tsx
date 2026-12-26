import { getTodayDate } from "../../hooks/useWorkoutForm";
import { useAuth } from "../../context/AuthContext";
import ExerciseSearch from "../../components/ExerciseSearch";
import {
  View,
  Text,
  Dimensions,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { LineChart } from "react-native-chart-kit";
import { api } from "../../services/api";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";

type Props = {
    navigation: NativeStackNavigationProp<any>;
};

export default function AnalyticsScreen({ navigation }: Props) {
  const { user } = useAuth();
  const [exercise, setExercise] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [mode, setMode] = useState<"every" | "monthly">("every");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    value: number;
    date: string;
  } | null>(null);

  const today = getTodayDate();
  const endpoint =
    mode === "every"
      ? `/workouts/analytics?exercise=${encodeURIComponent(searchTerm)}`
      : `/workouts/analytics/monthly?exercise=${encodeURIComponent(searchTerm)}`;

  const { data, isLoading: loading } = useQuery({
    queryKey: ["analytics", user?.id, today, searchTerm, mode],
    queryFn: () => api<{
      exercise: string;
      timeline: { date: string; e1rm: number; volume: number }[];
      analysis?: { status: string; slope: number } | { Message: string };
    }>(`${endpoint}&today=${today}`),
    enabled: !!user && !!searchTerm,
  });

  const searched = !!searchTerm;

  const labels = data?.timeline?.map((t: any) => t.date.slice(5)) ?? [];
  const maxLabels = 6;
  const displayLabels = labels.map((l: string, i: number) =>
    labels.length <= maxLabels || i % Math.ceil(labels.length / maxLabels) === 0
      ? l
      : ""
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back to profile"
          hitSlop={4}
        >
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Exercise Analytics</Text>
          <Text style={styles.subtitle}>Track your progression over time</Text>
        </View>
      </View>

      <View style={{ marginBottom: 20 }}>
        <ExerciseSearch
          value={exercise}
          showAlternatives={searched && data?.timeline.length === 0}
          onChange={(name) => {
            setExercise(name);
            setSearchTerm("");
            setTooltip(null);
          }}
          onSearch={(name) => {
            setSearchTerm(name);
          }}
        />
      </View>

      <View style={{ position: "relative", zIndex: 10, marginBottom: 16 }}>
        <TouchableOpacity
          style={styles.dropdownBtn}
          onPress={() => setDropdownOpen(!dropdownOpen)}
        >
          <Text style={styles.dropdownBtnText}>
            {mode === "every" ? "Every Workout" : "Monthly"}
          </Text>
          <Ionicons
            name={dropdownOpen ? "chevron-up" : "chevron-down"}
            size={18}
            color="#fff"
          />
        </TouchableOpacity>

        {dropdownOpen && (
          <View style={styles.dropdownMenu}>
            {(["every", "monthly"] as const).map((opt) => (
              <TouchableOpacity
                key={opt}
                style={styles.dropdownItem}
                onPress={() => {
                  setMode(opt);
                  setDropdownOpen(false);
                }}
              >
                <Text style={styles.dropdownItemText}>
                  {opt === "every" ? "Every Workout" : "Monthly"}
                </Text>
                {mode === opt && (
                  <Ionicons name="checkmark" size={18} color="#3C6E71" />
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {loading && (
        <ActivityIndicator
          color="#3C6E71"
          size="large"
          style={{ marginTop: 60 }}
        />
      )}

      {!loading && (data?.timeline?.length ?? 0) > 0 && (
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>
            Est. 1RM — {data?.exercise}
          </Text>

          {mode === "every" && data?.analysis && (
            "status" in data.analysis && data.analysis.status != null ? (
              <View style={styles.trendRow}>
                <View style={[
                  styles.trendBadge,
                  { backgroundColor:
                      data.analysis.status === "+" ? "#1B4332" :
                      data.analysis.status === "-" ? "#4A1520" : "#2a2a2a"
                  },
                ]}>
                  <Ionicons
                    name={
                      data.analysis.status === "+" ? "trending-up" :
                      data.analysis.status === "-" ? "trending-down" : "remove"
                    }
                    size={16}
                    color={
                      data.analysis.status === "+" ? "#52B788" :
                      data.analysis.status === "-" ? "#E5383B" : "#888"
                    }
                  />
                  <Text style={[
                    styles.trendText,
                    { color:
                        data.analysis.status === "+" ? "#52B788" :
                        data.analysis.status === "-" ? "#E5383B" : "#888"
                    },
                  ]}>
                    {data.analysis.status === "+" ? "Growing" :
                     data.analysis.status === "-" ? "Declining" :
                     data.analysis.status === "^" ? "Plateau" : "Unknown"}
                  </Text>
                </View>
                <Text style={styles.slopeText}>
                  {typeof data.analysis.slope === "number" && data.analysis.slope > 0 ? "+" : ""}
                  {typeof data.analysis.slope === "number"
                    ? data.analysis.slope.toFixed(2)
                    : "—"}
                  {" "}/ session
                </Text>
              </View>
            ) : "Message" in data.analysis ? (
              <Text style={styles.trendNotEnough}>Need 6+ sessions to show trend</Text>
            ) : null
          )}

          <LineChart
            data={{
              labels: displayLabels,
              datasets: [
                { data: data?.timeline?.map((t: any) => t.e1rm) ?? [] },
              ],
            }}
            width={Dimensions.get("window").width - 68}
            height={220}
            chartConfig={{
              backgroundColor: "#1a1a1a",
              backgroundGradientFrom: "#1a1a1a",
              backgroundGradientTo: "#1a1a1a",
              decimalPlaces: 0,
              color: (opacity = 1) => `rgba(108, 99, 255, ${opacity})`,
              labelColor: () => "#888",
              propsForDots: {
                r: "4",
                strokeWidth: "2",
                stroke: "#3C6E71",
              },
            }}
            onDataPointClick={({
              x,
              y,
              value,
              index,
            }: {
              x: number;
              y: number;
              value: number;
              index: number;
            }) =>
              setTooltip({
                x,
                y,
                value,
                date: data?.timeline?.[index]?.date ?? "",
              })
            }
            decorator={() =>
              tooltip ? (
                <View
                  style={{
                    position: "absolute",
                    left: tooltip.x - 30,
                    top: tooltip.y - 52,
                    backgroundColor: "#3C6E71",
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    minWidth: 60,
                  }}
                >
                  <Text style={styles.tooltipValue}>
                    {Math.round(tooltip.value)}
                  </Text>
                  <Text style={styles.tooltipDate}>{tooltip.date}</Text>
                </View>
              ) : null
            }
            bezier
            style={{ borderRadius: 12 }}
          />
        </View>
      )}

      {!loading && searched && data?.timeline?.length === 0 && (
        <View style={styles.emptyState}>
          <Ionicons name="analytics-outline" size={48} color="#333" />
          <Text style={styles.emptyTitle}>No data found</Text>
          <Text style={styles.emptySubtitle}>
            No history for "{searchTerm}"
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f0f0f",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#1a1a1a",
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#fff",
  },
  subtitle: {
    fontSize: 14,
    color: "#666",
    fontWeight: "500",
    marginTop: 2,
  },
  chartCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 16,
    padding: 14,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#fff",
    marginBottom: 12,
    marginLeft: 4,
  },
  trendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    marginHorizontal: 4,
  },
  trendBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  trendText: {
    fontSize: 13,
    fontWeight: "700",
  },
  slopeText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#666",
  },
  trendNotEnough: {
    fontSize: 13,
    fontWeight: "500",
    color: "#555",
    marginBottom: 12,
    marginLeft: 4,
  },
  tooltipValue: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  tooltipDate: {
    color: "#d7eeee",
    fontSize: 11,
    fontWeight: "500",
    marginTop: 2,
    textAlign: "center",
  },
  emptyState: {
    alignItems: "center",
    marginTop: 80,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#555",
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#444",
  },
  dropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  dropdownBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
  dropdownMenu: {
    position: "absolute",
    top: 52,
    left: 0,
    right: 0,
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dropdownItemText: {
    color: "#fff",
    fontSize: 15,
  },
});
