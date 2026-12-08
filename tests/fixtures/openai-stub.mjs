import assert from "node:assert/strict";

const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, config) => {
  if (String(input) !== "https://api.openai.com/v1/responses") return fetchOriginal(input, config);
  const request = JSON.parse(config.body);
  const command = JSON.parse(request.input);
  let answer = {};
  if (command.message?.startsWith("Teilnehmer A in A1")) {
    assert.deepEqual(command.participants, [{ index: 0, name: "Teilnehmer A" }]);
    assert.deepEqual(command.rooms, [{ index: 0, name: "A1" }]);
    answer = {
      summary: "Drei Termine", participant: 0, room: 0,
      sessions_count: 3, duration_minutes: 90,
      start_date: "2030-12-05", end_date: "2030-12-20", earliest_start: "17:30", latest_end: "19:00",
    };
  } else if (command.message === "Ungültige Zeitspanne") {
    answer = {
      summary: "Ungültig", sessions_count: 3, duration_minutes: 90,
      start_date: "2030-12-20", end_date: "2030-12-05",
    };
  }
  return Response.json({ output: [{ content: [{ type: "output_text", text: JSON.stringify(answer) }] }] });
};
