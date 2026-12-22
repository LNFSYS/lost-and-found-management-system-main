import { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { colors, radii, spacing } from "@/constants/theme";
import type { PostCatalog } from "@/services/api";
import {
  getSubLocationLabels,
  SimplePickerSheet,
  type SelectOption,
} from "./campus-location-picker";

export const MAX_TRANSIT_STOPS = 10;

export interface TransitStopDraft {
  tempId: string;
  areaId: string | null;
  buildingId: string | null;
  roomText: string;
  customLocation: string;
  startTime: string;
  endTime: string;
  timeEstimateText: string;
}

export interface LostRouteLocationsPickerProps {
  areas: PostCatalog["areas"];
  buildings: PostCatalog["buildings"];
  stops: TransitStopDraft[];
  onChangeStops: (stops: TransitStopDraft[]) => void;
  disabled?: boolean;
  error?: string;
}

export function createEmptyTransitStop(initial?: Partial<TransitStopDraft>): TransitStopDraft {
  return {
    tempId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    areaId: initial?.areaId ?? null,
    buildingId: initial?.buildingId ?? null,
    roomText: initial?.roomText ?? "",
    customLocation: initial?.customLocation ?? "",
    startTime: initial?.startTime ?? "",
    endTime: initial?.endTime ?? "",
    timeEstimateText: initial?.timeEstimateText ?? "",
  };
}

export function formatTransitTimeRange(
  startTime: string,
  endTime: string,
  fallbackText = ""
): string {
  if (startTime && endTime) return `${startTime} - ${endTime}`;
  if (startTime) return startTime;
  if (endTime) return endTime;
  return fallbackText;
}

export function parseTimeEstimateToRange(text: string | null | undefined): {
  startTime: string;
  endTime: string;
  timeEstimateText: string;
} {
  const raw = (text ?? "").trim();
  if (!raw) {
    return { startTime: "", endTime: "", timeEstimateText: "" };
  }
  const rangeMatch = raw.match(/^(\d{1,2}:\d{2})\s*[-–→]\s*(\d{1,2}:\d{2})$/);
  if (rangeMatch) {
    const startTime = normalizeHHMM(rangeMatch[1]);
    const endTime = normalizeHHMM(rangeMatch[2]);
    return {
      startTime,
      endTime,
      timeEstimateText: formatTransitTimeRange(startTime, endTime, raw),
    };
  }
  const singleMatch = raw.match(/^(\d{1,2}:\d{2})$/);
  if (singleMatch) {
    const startTime = normalizeHHMM(singleMatch[1]);
    return { startTime, endTime: "", timeEstimateText: startTime };
  }
  return { startTime: "", endTime: "", timeEstimateText: raw };
}

function normalizeHHMM(value: string): string {
  const [h = "00", m = "00"] = value.split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

function hhmmToDate(value: string): Date {
  const base = new Date();
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    base.setHours(Number(match[1]), Number(match[2]), 0, 0);
  } else {
    base.setSeconds(0, 0);
  }
  return base;
}

function dateToHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

type ActiveTimeTarget = {
  index: number;
  field: "startTime" | "endTime";
};

export function LostRouteLocationsPicker({
  areas,
  buildings,
  stops,
  onChangeStops,
  disabled = false,
  error,
}: LostRouteLocationsPickerProps) {
  const [areaSheetIndex, setAreaSheetIndex] = useState<number | null>(null);
  const [buildingSheetIndex, setBuildingSheetIndex] = useState<number | null>(null);
  const [iosTimeTarget, setIosTimeTarget] = useState<ActiveTimeTarget | null>(null);
  const [iosTempTime, setIosTempTime] = useState<Date>(new Date());

  const areaOptions: SelectOption[] = useMemo(
    () => areas.map((a) => ({ id: a.id, title: a.name })),
    [areas]
  );

  const activeAreaStop = areaSheetIndex !== null ? stops[areaSheetIndex] : null;
  const activeBuildingStop = buildingSheetIndex !== null ? stops[buildingSheetIndex] : null;
  const activeBuildingAreaId = activeBuildingStop?.areaId ?? null;
  const activeBuildingArea = activeBuildingAreaId
    ? areas.find((a) => a.id === activeBuildingAreaId)
    : undefined;
  const activeSubLabels = getSubLocationLabels(activeBuildingArea?.name);

  const activeBuildingOptions: SelectOption[] = useMemo(() => {
    if (!activeBuildingAreaId) return [];
    return buildings
      .filter((b) => b.areaId === activeBuildingAreaId)
      .map((b) => ({ id: b.id, title: b.name }));
  }, [activeBuildingAreaId, buildings]);

  const updateStop = (index: number, patch: Partial<TransitStopDraft>) => {
    const next = stops.map((stop, i) => (i === index ? { ...stop, ...patch } : stop));
    onChangeStops(next);
  };

  const handleAddStop = () => {
    if (disabled || stops.length >= MAX_TRANSIT_STOPS) return;
    const prevStop = stops[stops.length - 1];
    onChangeStops([
      ...stops,
      createEmptyTransitStop({ areaId: prevStop?.areaId ?? null }),
    ]);
  };

  const handleRemoveStop = (index: number) => {
    if (disabled || stops.length <= 1) return;
    onChangeStops(stops.filter((_, i) => i !== index));
  };

  const applyStopTime = (
    index: number,
    field: "startTime" | "endTime",
    hhmm: string
  ) => {
    const current = stops[index];
    if (!current) return;

    if (field === "startTime") {
      let nextEnd = current.endTime;
      if (nextEnd && hhmm && nextEnd < hhmm) {
        nextEnd = "";
      }
      updateStop(index, {
        startTime: hhmm,
        endTime: nextEnd,
        timeEstimateText: formatTransitTimeRange(hhmm, nextEnd),
      });
      return;
    }

    if (current.startTime && hhmm && hhmm < current.startTime) {
      Alert.alert(
        "Khung giờ chưa hợp lệ",
        "Giờ rời khỏi chặng phải sau hoặc bằng giờ bắt đầu."
      );
      return;
    }

    updateStop(index, {
      endTime: hhmm,
      timeEstimateText: formatTransitTimeRange(current.startTime, hhmm),
    });
  };

  const clearStopTime = (index: number, field: "startTime" | "endTime") => {
    if (disabled) return;
    const current = stops[index];
    if (!current) return;
    const nextStart = field === "startTime" ? "" : current.startTime;
    const nextEnd = field === "endTime" ? "" : current.endTime;
    updateStop(index, {
      startTime: nextStart,
      endTime: nextEnd,
      timeEstimateText: formatTransitTimeRange(nextStart, nextEnd),
    });
  };

  const openTimePicker = (index: number, field: "startTime" | "endTime") => {
    if (disabled) return;
    const stop = stops[index];
    if (!stop) return;
    const fallbackValue =
      stop[field] ||
      (field === "endTime" ? stop.startTime : "") ||
      (index > 0 ? stops[index - 1]?.endTime || stops[index - 1]?.startTime : "") ||
      "";
    const initialDate = hhmmToDate(fallbackValue);

    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: initialDate,
        mode: "time",
        is24Hour: true,
        onChange: (event, selectedDate) => {
          if (event.type === "set" && selectedDate) {
            applyStopTime(index, field, dateToHHMM(selectedDate));
          }
        },
      });
      return;
    }

    if (Platform.OS === "ios") {
      setIosTempTime(initialDate);
      setIosTimeTarget({ index, field });
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.routeHeader}>
        <View style={styles.routeHeaderTextWrap}>
          <Text style={styles.routeTitle}>
            Các địa điểm đã đi qua ({stops.length}/{MAX_TRANSIT_STOPS} chặng)
          </Text>
          <Text style={styles.routeSubtitle}>
            Hệ thống và AI sẽ so khớp với tất cả các chặng bạn đã đi qua (ví dụ: Tòa Alpha P.312, Căn tin...)
          </Text>
        </View>
        <Pressable
          onPress={handleAddStop}
          disabled={disabled || stops.length >= MAX_TRANSIT_STOPS}
          style={({ pressed }) => [
            styles.addStopBtn,
            (disabled || stops.length >= MAX_TRANSIT_STOPS) && styles.addStopBtnDisabled,
            pressed && !disabled && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Thêm chặng"
        >
          <MaterialCommunityIcons name="plus" size={16} color={colors.surface} />
          <Text style={styles.addStopText}>Thêm chặng</Text>
        </Pressable>
      </View>

      <View style={styles.stopsList}>
        {stops.map((stop, index) => {
          const selectedArea = stop.areaId
            ? areas.find((a) => a.id === stop.areaId)
            : undefined;
          const stopBuildings = stop.areaId
            ? buildings.filter((b) => b.areaId === stop.areaId)
            : [];
          const selectedBuilding = stop.buildingId
            ? buildings.find((b) => b.id === stop.buildingId)
            : undefined;
          const subLabels = getSubLocationLabels(selectedArea?.name);

          return (
            <View key={stop.tempId} style={styles.stopCard}>
              <View style={styles.stopHeader}>
                <View style={styles.stopBadge}>
                  <MaterialCommunityIcons
                    name="map-marker-path"
                    size={14}
                    color={colors.primary}
                  />
                  <Text style={styles.stopBadgeText}>Chặng {index + 1}</Text>
                </View>

                {stops.length > 1 ? (
                  <Pressable
                    onPress={() => handleRemoveStop(index)}
                    disabled={disabled}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      pressed && !disabled && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Xóa chặng ${index + 1}`}
                  >
                    <MaterialCommunityIcons
                      name="trash-can-outline"
                      size={18}
                      color={colors.danger}
                    />
                  </Pressable>
                ) : null}
              </View>

              {/* Area & Building row */}
              <View style={styles.pickerRow}>
                <View style={styles.pickerCol}>
                  <Text style={styles.miniLabel}>Khu vực</Text>
                  <Pressable
                    disabled={disabled}
                    onPress={() => setAreaSheetIndex(index)}
                    style={({ pressed }) => [
                      styles.selectTrigger,
                      disabled && styles.disabledControl,
                      pressed && !disabled && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Chặng ${index + 1} - Khu vực`}
                  >
                    <Text
                      style={[
                        styles.selectText,
                        !selectedArea && styles.placeholderText,
                      ]}
                      numberOfLines={1}
                    >
                      {selectedArea ? selectedArea.name : "Chọn khu vực"}
                    </Text>
                    <MaterialCommunityIcons
                      name="chevron-down"
                      size={16}
                      color={colors.muted}
                    />
                  </Pressable>
                </View>

                {(!stop.areaId || stopBuildings.length > 0) ? (
                  <View style={styles.pickerCol}>
                    <Text style={styles.miniLabel}>{subLabels.label}</Text>
                    <Pressable
                      disabled={disabled || !stop.areaId}
                      onPress={() => setBuildingSheetIndex(index)}
                      style={({ pressed }) => [
                        styles.selectTrigger,
                        (disabled || !stop.areaId) && styles.disabledControl,
                        pressed && !disabled && Boolean(stop.areaId) && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Chặng ${index + 1} - ${subLabels.label}`}
                    >
                      <Text
                        style={[
                          styles.selectText,
                          !selectedBuilding && styles.placeholderText,
                        ]}
                        numberOfLines={1}
                      >
                        {selectedBuilding
                          ? selectedBuilding.name
                          : subLabels.placeholder}
                      </Text>
                      <MaterialCommunityIcons
                        name="chevron-down"
                        size={16}
                        color={colors.muted}
                      />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {/* Room / detail */}
              <View style={styles.inputWrap}>
                <MaterialCommunityIcons
                  name="door-open"
                  size={17}
                  color={colors.muted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  value={stop.roomText}
                  onChangeText={(text) =>
                    updateStop(index, { roomText: text.slice(0, 100) })
                  }
                  placeholder="Phòng / vị trí (vd: P.312)"
                  placeholderTextColor={colors.muted}
                  editable={!disabled}
                  maxLength={100}
                />
              </View>

              {/* Custom location */}
              <View style={styles.inputWrap}>
                <MaterialCommunityIcons
                  name="compass-outline"
                  size={17}
                  color={colors.muted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  value={stop.customLocation}
                  onChangeText={(text) =>
                    updateStop(index, { customLocation: text.slice(0, 255) })
                  }
                  placeholder="Hoặc vị trí khác (vd: Căn tin, Bãi xe)"
                  placeholderTextColor={colors.muted}
                  editable={!disabled}
                  maxLength={255}
                />
              </View>

              {/* Time range at stop */}
              <View style={styles.timeRow}>
                <View style={styles.timeTitleRow}>
                  <MaterialCommunityIcons
                    name="clock-outline"
                    size={15}
                    color={colors.muted}
                  />
                  <Text style={styles.timeTitle}>Khung giờ có mặt (tùy chọn)</Text>
                </View>

                <View style={styles.timeRangeRow}>
                  {/* Start time */}
                  <View style={styles.timeCellWrap}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => openTimePicker(index, "startTime")}
                      style={({ pressed }) => [
                        styles.timeBtn,
                        pressed && !disabled && styles.pressed,
                      ]}
                    >
                      <Text style={styles.timePrefix}>Từ</Text>
                      <Text
                        style={[
                          styles.timeValue,
                          !stop.startTime && styles.placeholderText,
                        ]}
                      >
                        {stop.startTime || "--:--"}
                      </Text>
                    </Pressable>
                    {Platform.OS === "web" ? (
                      <input
                        type="time"
                        value={stop.startTime}
                        disabled={disabled}
                        onChange={(e) => applyStopTime(index, "startTime", e.target.value)}
                        style={{
                          position: "absolute",
                          inset: 0,
                          opacity: 0,
                          cursor: disabled ? "not-allowed" : "pointer",
                        }}
                      />
                    ) : null}
                    {stop.startTime ? (
                      <Pressable
                        onPress={() => clearStopTime(index, "startTime")}
                        hitSlop={6}
                        style={styles.clearTimeBtn}
                        accessibilityLabel="Xóa giờ bắt đầu"
                      >
                        <MaterialCommunityIcons
                          name="close-circle"
                          size={15}
                          color={colors.muted}
                        />
                      </Pressable>
                    ) : null}
                  </View>

                  <Text style={styles.timeArrow}>→</Text>

                  {/* End time */}
                  <View style={styles.timeCellWrap}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => openTimePicker(index, "endTime")}
                      style={({ pressed }) => [
                        styles.timeBtn,
                        pressed && !disabled && styles.pressed,
                      ]}
                    >
                      <Text style={styles.timePrefix}>Đến</Text>
                      <Text
                        style={[
                          styles.timeValue,
                          !stop.endTime && styles.placeholderText,
                        ]}
                      >
                        {stop.endTime || "--:--"}
                      </Text>
                    </Pressable>
                    {Platform.OS === "web" ? (
                      <input
                        type="time"
                        value={stop.endTime}
                        disabled={disabled}
                        onChange={(e) => applyStopTime(index, "endTime", e.target.value)}
                        style={{
                          position: "absolute",
                          inset: 0,
                          opacity: 0,
                          cursor: disabled ? "not-allowed" : "pointer",
                        }}
                      />
                    ) : null}
                    {stop.endTime ? (
                      <Pressable
                        onPress={() => clearStopTime(index, "endTime")}
                        hitSlop={6}
                        style={styles.clearTimeBtn}
                        accessibilityLabel="Xóa giờ kết thúc"
                      >
                        <MaterialCommunityIcons
                          name="close-circle"
                          size={15}
                          color={colors.muted}
                        />
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                {!stop.startTime && !stop.endTime && stop.timeEstimateText ? (
                  <Text style={styles.legacyTimeHint}>
                    Ghi chú giờ hiện tại: {stop.timeEstimateText}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* Area Picker Sheet */}
      <SimplePickerSheet
        visible={areaSheetIndex !== null}
        title={`Chọn khu vực · Chặng ${(areaSheetIndex ?? 0) + 1}`}
        subtitle="Chọn khu vực bạn đã đi qua"
        options={areaOptions}
        selectedId={activeAreaStop?.areaId ?? null}
        onSelect={(areaId) => {
          if (areaSheetIndex === null) return;
          const current = stops[areaSheetIndex];
          const existingBuilding = current?.buildingId
            ? buildings.find((b) => b.id === current.buildingId)
            : null;
          const keepBuilding =
            existingBuilding && existingBuilding.areaId === areaId
              ? current?.buildingId
              : null;
          updateStop(areaSheetIndex, {
            areaId,
            buildingId: keepBuilding,
          });
        }}
        onClose={() => setAreaSheetIndex(null)}
        allowClear
        clearLabel="Bỏ chọn khu vực"
        emptyLabel="Không có khu vực nào"
      />

      {/* Building Picker Sheet */}
      <SimplePickerSheet
        visible={buildingSheetIndex !== null}
        title={`${activeSubLabels.label} · Chặng ${(buildingSheetIndex ?? 0) + 1}`}
        subtitle={
          activeBuildingArea
            ? `Thuộc ${activeBuildingArea.name}`
            : "Chọn địa điểm cụ thể"
        }
        options={activeBuildingOptions}
        selectedId={activeBuildingStop?.buildingId ?? null}
        onSelect={(buildingId) => {
          if (buildingSheetIndex === null) return;
          updateStop(buildingSheetIndex, { buildingId });
        }}
        onClose={() => setBuildingSheetIndex(null)}
        allowClear
        clearLabel="Bỏ chọn địa điểm"
        emptyLabel="Không có địa điểm nào trong khu vực này"
      />

      {/* iOS Time Spinner Modal */}
      {Platform.OS === "ios" && iosTimeTarget !== null && (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => setIosTimeTarget(null)}
        >
          <View style={iosStyles.backdrop}>
            <Pressable
              style={iosStyles.backdropDismiss}
              onPress={() => setIosTimeTarget(null)}
            />
            <View style={iosStyles.sheet}>
              <SafeAreaView edges={["bottom"]}>
                <View style={iosStyles.toolbar}>
                  <Pressable
                    onPress={() => setIosTimeTarget(null)}
                    style={iosStyles.toolbarBtn}
                  >
                    <Text style={iosStyles.cancelText}>Hủy</Text>
                  </Pressable>
                  <Text style={iosStyles.toolbarTitle}>
                    {iosTimeTarget.field === "startTime" ? "Chọn giờ đến" : "Chọn giờ rời"}
                  </Text>
                  <Pressable
                    onPress={() => {
                      applyStopTime(
                        iosTimeTarget.index,
                        iosTimeTarget.field,
                        dateToHHMM(iosTempTime)
                      );
                      setIosTimeTarget(null);
                    }}
                    style={iosStyles.toolbarBtn}
                  >
                    <Text style={iosStyles.confirmText}>Xong</Text>
                  </Pressable>
                </View>
                <View style={iosStyles.pickerContainer}>
                  <DateTimePicker
                    value={iosTempTime}
                    mode="time"
                    display="spinner"
                    is24Hour
                    onChange={(_, selected) => {
                      if (selected) setIosTempTime(selected);
                    }}
                    textColor={colors.ink}
                  />
                </View>
              </SafeAreaView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  routeHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  routeHeaderTextWrap: {
    flex: 1,
    gap: 2,
  },
  routeTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.ink,
  },
  routeSubtitle: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  addStopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.control,
  },
  addStopBtnDisabled: {
    opacity: 0.45,
  },
  addStopText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.surface,
  },
  stopsList: {
    gap: spacing.md,
  },
  stopCard: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.sm,
  },
  stopHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stopBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  stopBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary,
  },
  deleteBtn: {
    padding: 4,
  },
  pickerRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  pickerCol: {
    flex: 1,
    gap: 4,
  },
  miniLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.ink,
  },
  selectTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    height: 44,
    gap: 4,
  },
  selectText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500",
    color: colors.ink,
  },
  placeholderText: {
    color: colors.muted,
    fontWeight: "400",
  },
  disabledControl: {
    backgroundColor: colors.surfaceMuted,
    opacity: 0.65,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    height: 44,
  },
  inputIcon: {
    marginRight: spacing.xs,
  },
  textInput: {
    flex: 1,
    fontSize: 13,
    color: colors.ink,
    height: "100%",
  },
  timeRow: {
    gap: 6,
    paddingTop: 2,
  },
  timeTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  timeTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  timeRangeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  timeCellWrap: {
    flex: 1,
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    height: 40,
    paddingHorizontal: spacing.sm,
  },
  timeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: "100%",
  },
  timePrefix: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  timeValue: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.ink,
  },
  clearTimeBtn: {
    paddingLeft: 4,
  },
  timeArrow: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.muted,
  },
  legacyTimeHint: {
    fontSize: 11,
    color: colors.muted,
    fontStyle: "italic",
  },
  errorText: {
    fontSize: 12,
    color: colors.danger,
  },
  pressed: {
    opacity: 0.78,
  },
});

const iosStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.lg,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toolbarTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.ink,
  },
  toolbarBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  cancelText: {
    fontSize: 15,
    color: colors.muted,
    fontWeight: "500",
  },
  confirmText: {
    fontSize: 15,
    color: colors.primary,
    fontWeight: "700",
  },
  pickerContainer: {
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
});
