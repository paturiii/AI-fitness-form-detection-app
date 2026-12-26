import type { LastAttempt } from "../hooks/useExerciseOptions";
import ExerciseSearch from "./ExerciseSearch";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../services/values";

export type SetEntry = { reps: string; weight: string };
export type ExerciseEntry = { name: string; sets: SetEntry[] };

type Props = {
    exercise: ExerciseEntry;
    lastAttempt?: LastAttempt;
    canRemove: boolean;
    onNameChange: (name: string) => void;
    onAddSet: () => void;
    onRemoveSet: (setIndex: number) => void;
    onUpdateSet: (setIndex: number, field: keyof SetEntry, value: string) => void;
    onRemove: () => void;
};

export default function ExerciseCard({
    exercise,
    lastAttempt,
    canRemove,
    onNameChange,
    onAddSet,
    onRemoveSet,
    onUpdateSet,
    onRemove,
}: Props) {
    return (
        <View style={styles.card}>
            <View style={styles.header}>
                <ExerciseSearch value={exercise.name} onChange={onNameChange} />
                {canRemove && (
                    <TouchableOpacity style={{ paddingTop: 10 }} onPress={onRemove}>
                        <Ionicons name="close-circle" size={24} color="#ff4444" />
                    </TouchableOpacity>
                )}
            </View>

            {lastAttempt?.sets && lastAttempt.sets.length > 0 && (
                <View style={styles.previous}>
                    <View style={styles.previousHeading}>
                        <Ionicons name="time-outline" size={15} color="#9ad4cf" />
                        <Text style={styles.previousTitle}>
                            Last attempt · {new Date(lastAttempt.date + "T00:00:00").toLocaleDateString()}
                            {" · "}{lastAttempt.sets.length} {lastAttempt.sets.length === 1 ? "set" : "sets"}
                        </Text>
                    </View>
                    {lastAttempt.sets.map(({ reps, weight }, index) => (
                        <View key={index} style={styles.setRow} accessible
                            accessibilityLabel={`Set ${index + 1}, ${reps} ${reps === 1 ? "rep" : "reps"} at ${weight} ${weight === 1 ? "pound" : "pounds"}`}>
                            <Text style={styles.previousLabel}>Set {index + 1}</Text>
                            <Text style={styles.previousValue}>{reps} {reps === 1 ? "rep" : "reps"}</Text>
                            <Text style={styles.previousValue}>{weight} lbs</Text>
                        </View>
                    ))}
                </View>
            )}

            {exercise.sets.map((set, setIndex) => (
                <View key={setIndex} style={styles.setRow}>
                    <Text style={styles.setLabel}>Set {setIndex + 1}</Text>
                    <TextInput
                        style={[styles.input, styles.smallInput]}
                        placeholder="Reps"
                        placeholderTextColor="#888"
                        keyboardType="numeric"
                        value={set.reps}
                        onChangeText={(v) => onUpdateSet(setIndex, "reps", v)}
                    />
                    <TextInput
                        style={[styles.input, styles.smallInput]}
                        placeholder="lbs"
                        placeholderTextColor="#888"
                        keyboardType="numeric"
                        value={set.weight}
                        onChangeText={(v) => onUpdateSet(setIndex, "weight", v)}
                    />
                    {exercise.sets.length > 1 && (
                        <TouchableOpacity onPress={() => onRemoveSet(setIndex)}>
                            <Ionicons name="remove-circle-outline" size={20} color="#ff4444" />
                        </TouchableOpacity>
                    )}
                </View>
            ))}

            <TouchableOpacity style={styles.addSetBtn} onPress={onAddSet}>
                <Ionicons name="add-circle-outline" size={16} color="#888" />
                <Text style={styles.addSetText}>Add Set</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: "#1a1a1a",
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
    },

    header: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 8,
        marginBottom: 12,
    },

    previous: {
        backgroundColor: "#202e2e",
        borderRadius: 8,
        padding: 10,
        marginBottom: 12,
        gap: 6,
    },

    previousHeading: { flexDirection: "row", alignItems: "center", gap: 5 },
    previousTitle: { flexShrink: 1, color: "#9ad4cf", fontSize: 13, fontWeight: "600" },
    previousLabel: { flex: 1, color: "#b7cecb", fontSize: 13 },
    previousValue: { flex: 1, color: "#eee", fontSize: 13, fontVariant: ["tabular-nums"] },

    input: {
        backgroundColor: colors.inputfields,
        color: "white",
        borderRadius: 8,
        padding: 12,
        fontSize: 16,
        marginBottom: 8,
    },

    setRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
    },

    setLabel: {
        color: "#888",
        fontSize: 13,
        width: 40,
    },

    smallInput: {
        flex: 1,
    },

    addSetBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        marginTop: 4,
    },

    addSetText: {
        color: "#888",
        fontSize: 13,
    },
});
