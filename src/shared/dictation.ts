/**
 * Abstand der Leerzeichen, mit denen THub für den Sprach-Knopf die Leertaste hält (Ticket 81): die Tastenwiederholung von
 * Windows in der schnellsten Stufe, seiner Voreinstellung, rund 30 in der Sekunde. Die Zeitgeber von Windows laufen in
 * Schritten von 15,6 ms und runden auf: 30 ms ergeben gemessen rund 31 ms, 33 ms schon 47 ms. Der Kern schickt in diesem
 * Takt, die Oberfläche schätzt damit, wie viele seit einem Zeitpunkt gingen.
 */
export const SPACE_INTERVAL_MS = 30;
