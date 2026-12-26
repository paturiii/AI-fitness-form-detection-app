import { useRef, useState } from "react";
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { createExerciseSearch } from "../services/exerciseSearch";
import { useExerciseOptions, type Options } from "../hooks/useExerciseOptions";
import { colors } from "../services/values";

type Props = {
  value: string;
  onChange: (name: string) => void;
  showAlternatives?: boolean;
  onSearch?: (name: string) => void;
};

const historySearch = (data: Options) => createExerciseSearch(data.history, data.aliases);
const workoutSearch = (data: Options) => createExerciseSearch(data.suggestions, data.aliases);

export default function ExerciseSearch({ value, onChange, onSearch, showAlternatives = false }: Props) {
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const showMatches = focused || showAlternatives;
  const { data: search } = useQuery({
    ...useExerciseOptions(),
    select: onSearch ? historySearch : workoutSearch,
  });
  const matches = showMatches && search ? search(value) : [];

  function select(name: string) {
    if (!name.trim()) return;
    input.current?.blur();
    onChange(name.trim());
    onSearch?.(name.trim());
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <TextInput
          ref={input}
          style={styles.input}
          accessibilityLabel="Exercise name"
          placeholder={onSearch ? "Search workout history" : "Search or add exercise"}
          placeholderTextColor="#888"
          autoCorrect={false}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={() => select(value)}
          returnKeyType={onSearch ? "search" : "done"}
        />
        {onSearch && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Search"
            style={styles.button} onPress={() => select(value)}>
            <Ionicons name="search" size={20} color="white" />
          </TouchableOpacity>
        )}
      </View>
      {showAlternatives && !focused && matches.length > 0 && (
        <Text style={styles.hint}>Did you mean…</Text>
      )}
      {matches.map(name => (
        <TouchableOpacity key={name} accessibilityRole="button"
          {...(Platform.OS === "web" && {
            onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
          })}
          style={styles.option} onPress={() => select(name)}>
          <Ionicons name={onSearch ? "time-outline" : "barbell-outline"} size={18} color="#aaa" />
          <Text style={styles.name}>{name}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, flexShrink: 1 },
  row: { flexDirection: "row", gap: 10 },
  input: {
    flex: 1, backgroundColor: colors.inputfields, color: "white",
    borderRadius: 8, padding: 12, fontSize: 16,
  },
  button: {
    width: 48, height: 48, borderRadius: 12, backgroundColor: "#3C6E71",
    justifyContent: "center", alignItems: "center",
  },
  option: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 12, minHeight: 44, borderBottomWidth: 1, borderColor: "#303030",
  },
  hint: { color: "#aaa", marginTop: 12 },
  name: { color: "white", fontSize: 15, flexShrink: 1 },
});
