import { describe, expect, it } from "vitest";
import { enHorarioNocturno, hora12 } from "../src/noche";

const a = (h: number, m = 0) => new Date(2027, 0, 2, h, m);

describe("oscuro de noche", () => {
  it("cruza la medianoche", () => {
    expect(enHorarioNocturno(a(20), "20:00", "06:00")).toBe(true);
    expect(enHorarioNocturno(a(19, 59), "20:00", "06:00")).toBe(false);
    expect(enHorarioNocturno(a(0), "20:00", "06:00")).toBe(true);
    expect(enHorarioNocturno(a(5, 59), "20:00", "06:00")).toBe(true);
    expect(enHorarioNocturno(a(6), "20:00", "06:00")).toBe(false);
  });

  it("con horas iguales nunca se activa", () => {
    expect(enHorarioNocturno(a(20), "20:00", "20:00")).toBe(false);
    expect(enHorarioNocturno(a(3), "20:00", "20:00")).toBe(false);
  });

  it("rango dentro del mismo día", () => {
    expect(enHorarioNocturno(a(13), "13:00", "15:00")).toBe(true);
    expect(enHorarioNocturno(a(15), "13:00", "15:00")).toBe(false);
    expect(enHorarioNocturno(a(12, 59), "13:00", "15:00")).toBe(false);
  });

  it("formatea en 12 horas", () => {
    expect(hora12("20:00")).toBe("8:00 p. m.");
    expect(hora12("06:00")).toBe("6:00 a. m.");
    expect(hora12("00:30")).toBe("12:30 a. m.");
  });
});
