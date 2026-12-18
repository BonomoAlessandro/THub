/**
 * Abstand der Leerzeichen, mit denen THub für den Sprach-Knopf die Leertaste hält (Ticket 81): die Tastenwiederholung von
 * Windows in der schnellsten Stufe, seiner Voreinstellung, rund 30 in der Sekunde. Die Zeitgeber von Windows laufen in
 * Schritten von 15,6 ms und runden auf: 30 ms ergeben gemessen rund 31 ms, 33 ms schon 47 ms. Der Kern schickt in diesem
 * Takt, die Oberfläche schätzt damit, wie viele seit einem Zeitpunkt gingen.
 */
export const SPACE_INTERVAL_MS = 30;

/**
 * Pause zwischen dem ersten und dem zweiten Leerzeichen, wie bei einer wirklich gehaltenen Taste: Windows wartet je nach
 * Einstellung 250 bis 1000 ms, bevor sie sich wiederholt. Mit diesem Muster funktioniert das Diktat nachweislich; ein
 * Takt, der sofort schnell beginnt, kommt von keiner Tastatur. Genommen ist die kürzeste Stufe.
 */
export const REPEAT_DELAY_MS = 250;
