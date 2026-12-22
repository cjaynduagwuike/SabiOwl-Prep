import { describe, expect, it } from "vitest";
import { stripOptionPrefix } from "../../src/lib/optionText";
import { getCalibrationStatus } from "../../src/lib/calibrationStatus";

describe("shared display helpers", () => {
  it("strips only the duplicate option key", () => {
    expect(stripOptionPrefix(" a)  x^2 + 1", "A")).toBe("x^2 + 1");
    expect(stripOptionPrefix("A. A. 4", "A")).toBe("4");
    expect(stripOptionPrefix("B. B. 8", "B")).toBe("8");
    expect(stripOptionPrefix("B. Beta", "A")).toBe("B. Beta");
    expect(stripOptionPrefix("A-level algebra", "A")).toBe("A-level algebra");
  });

  it("maps missing and signed calibration scores", () => {
    expect(getCalibrationStatus(null).label).toBe("Building baseline");
    expect(getCalibrationStatus(-25).label).toBe("Overconfident");
    expect(getCalibrationStatus(0).label).toBe("Balanced");
    expect(getCalibrationStatus(30).label).toBe("Well-Calibrated");
  });
});
