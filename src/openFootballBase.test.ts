import { describe, expect, it } from "vitest";
import { groupByClub, matches, shortName, toImportedPlayer } from "./openFootballBase";

describe("OpenFootballBase", () => {
  const rows = [
    { club: "Club A", competition: "FRA-L1", player: "Zoé Martin", shirt_number: 9, position: "FW", nationality: "France", stint: "unknown" },
    { club: "Club A", competition: "FRA-L1", player: "Jean Dupont", shirt_number: 1, position: "GK", nationality: "", stint: "loan_in" },
    { club: "Club A", competition: "FRA-L1", player: "Parti Ailleurs", shirt_number: 5, position: "DF", stint: "left_mid" },
    { club: "Club A", competition: "FRA-L1", player: "Sans Numéro", shirt_number: null, position: "", stint: "unknown" },
    { club: "Club B", competition: "ESP-LL", player: "José Núñez", shirt_number: 4, position: "DF", stint: "unknown" },
  ];

  it("groups squads by club, drops players who left, sorts by number", () => {
    const clubs = groupByClub(rows);
    expect(clubs.map((c) => c.club)).toEqual(["Club A", "Club B"]);
    expect(clubs[0].players.map((p) => p.player)).toEqual(["Jean Dupont", "Zoé Martin", "Sans Numéro"]);
    expect(clubs[0].players[2]).toEqual({ club: "Club A", competition: "FRA-L1", player: "Sans Numéro" });
  });

  it("matches word prefixes, ignoring accents and case", () => {
    expect(matches("José Núñez", "nun")).toBe(true);
    expect(matches("José Núñez", "jose nu")).toBe(true);
    expect(matches("José Núñez", "unez")).toBe(false);
    expect(matches("Paris Saint-Germain F.C.", "germain")).toBe(true);
    expect(matches("Anything", "  ")).toBe(false);
  });

  it("shortens a full name to the surname", () => {
    expect(shortName("Kylian Mbappé")).toBe("Mbappé");
    expect(shortName("Pierre-Emile Højbjerg")).toBe("Højbjerg");
    expect(shortName("Frenkie de Jong")).toBe("de Jong");
    expect(shortName("Kevin De Bruyne")).toBe("De Bruyne");
    expect(shortName("Edwin van der Sar")).toBe("van der Sar");
    expect(shortName("Ben White")).toBe("White");
    expect(shortName("Gabriel Veron Jr.")).toBe("Veron Jr.");
    expect(shortName("Vinícius Júnior")).toBe("Vinícius Júnior");
    expect(shortName("Vitinha")).toBe("Vitinha");
    expect(shortName("John Smith (footballer)")).toBe("Smith");
  });

  it("maps a squad row to a roster player", () => {
    const [a] = groupByClub(rows);
    expect(toImportedPlayer(a.players[1])).toEqual({
      name: "Zoé Martin",
      number: 9,
      position: "BU",
      attributes: { Nationalité: "France" },
    });
    expect(toImportedPlayer(a.players[0])).toEqual({ name: "Jean Dupont", number: 1, position: "G" });
    expect(toImportedPlayer(a.players[0], true).name).toBe("Dupont");
  });
});
