/** Sample statements used by the parser and view tests. */

export const MT940_SAMPLE = `:20:STARTUMS
:25:10020030/1234567
:28C:00001/001
:60F:C261031EUR1500,00
:61:2611020102D12,50NMSCNONREF
:86:177?00KARTENZAHLUNG?10931?20Kartenzahlung REWE Markt
?21Berlin?32REWE Markt GmbH ?33Filiale 12
:61:2611030103D1234,56NTRFNONREF
:86:805?00UEBERWEISUNG?20Miete November?32Hausverwaltung Mueller
:61:2611050105C2500,00NTRFNONREF
:86:051?00GUTSCHRIFT?20Gehalt?32Arbeitgeber AG
:61:2611060106RC5,00NMSCNONREF
:86:Rueckbuchung Kiosk am Eck
:62F:C261106EUR2747,94
-`;

export const CSV_SAMPLE_DE = `Buchungstag;Empfänger;Verwendungszweck;Betrag
02.11.2026;REWE Markt;Einkauf;-12,50
03.11.2026;Hausverwaltung Mueller;Miete;-1.234,56
05.11.2026;Arbeitgeber AG;Gehalt;2.500,00
`;

export const CSV_SAMPLE_EN = `Date,Payee,Amount
2026-11-02,"Cafe, Corner",-4.20
2026-11-03,Bahn,-39.90
`;
