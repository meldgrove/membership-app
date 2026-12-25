import type { ExperimentInput } from "@membership/shared/api/admin";
import type { LocalizedText } from "@membership/shared/dimensions";

const t = (de: string, en: string): LocalizedText => ({ de, en });

/** The first experiments: two per dimension. Admins change them in the admin app. */
export const DEFAULT_EXPERIMENTS: ExperimentInput[] = [
  {
    dimension: "direction",
    title: t("Ein Satz, der entscheidet", "One sentence that decides"),
    summary: t(
      "Formuliert in einem Satz, wofür ihr KI einsetzt, und prüft ihn an echten Entscheidungen.",
      "Write one sentence about what you use AI for, and test it on real decisions.",
    ),
    goal: t(
      "Alle können begründen, warum ihr KI für eine Aufgabe nutzt oder nicht.",
      "Everyone can explain why you use AI for a task or don't.",
    ),
    steps: [
      t(
        "Sammelt fünf Aufgaben, bei denen ihr über KI nachdenkt.",
        "Collect five tasks where you are considering AI.",
      ),
      t(
        "Schreibt gemeinsam einen Satz: Wir nutzen KI, um …, aber nicht für …",
        "Write one sentence together: We use AI to …, but not for …",
      ),
      t(
        "Entscheidet alle fünf Aufgaben nur mit diesem Satz.",
        "Decide on all five tasks using only that sentence.",
      ),
      t(
        "Ändert den Satz, wo er nicht geholfen hat, und teilt ihn mit allen.",
        "Change the sentence where it did not help, and share it with everyone.",
      ),
    ],
    success: t(
      "Zwei Personen kommen mit dem Satz unabhängig voneinander zur gleichen Entscheidung.",
      "Two people independently reach the same decision with the sentence.",
    ),
    effort: "small",
    weeks: 2,
    published: true,
  },
  {
    dimension: "direction",
    title: t("Leitung macht vor", "Leadership goes first"),
    summary: t(
      "Die Leitung erledigt vier Wochen lang eine eigene Aufgabe mit KI und zeigt offen, wie es läuft.",
      "For four weeks, leadership does one of its own tasks with AI and openly shows how it goes.",
    ),
    goal: t(
      "KI ist sichtbar Teil der normalen Arbeit und keine Nebensache Einzelner.",
      "AI is visibly part of normal work and not a side project of a few.",
    ),
    steps: [
      t(
        "Wählt eine Aufgabe der Leitung, die jede Woche vorkommt.",
        "Choose a leadership task that comes up every week.",
      ),
      t("Erledigt sie vier Wochen lang mit KI.", "Do it with AI for four weeks."),
      t(
        "Zeigt jede Woche fünf Minuten lang Ergebnis und Fehler im Team.",
        "Show the result and the mistakes to the team for five minutes each week.",
      ),
      t("Entscheidet gemeinsam, was davon andere übernehmen.", "Decide together what others will take over."),
    ],
    success: t(
      "Mindestens zwei weitere Personen probieren danach eine eigene Aufgabe aus.",
      "Afterwards, at least two more people try a task of their own.",
    ),
    effort: "small",
    weeks: 4,
    published: true,
  },
  {
    dimension: "execution",
    title: t("Vom Einzelchat zum Teamablauf", "From private chat to team workflow"),
    summary: t(
      "Macht aus einem guten KI-Chat einen Ablauf, den auch andere nutzen können.",
      "Turn one good AI chat into a workflow that others can use too.",
    ),
    goal: t(
      "Eine wiederkehrende Aufgabe läuft gut, egal wer sie übernimmt.",
      "A recurring task goes well, whoever does it.",
    ),
    steps: [
      t(
        "Wählt eine Aufgabe, die eine Person schon gut mit KI löst.",
        "Choose a task that one person already does well with AI.",
      ),
      t(
        "Schreibt auf: Ausgangsmaterial, Anweisung, Beispiel für ein gutes Ergebnis, Prüfung durch einen Menschen.",
        "Write down: the input, the instruction, an example of a good result, and the check by a person.",
      ),
      t(
        "Zwei andere Personen nutzen den Ablauf ohne Hilfe.",
        "Two other people use the workflow without help.",
      ),
      t(
        "Verbessert, was unklar war, und legt den Ablauf an einen gemeinsamen Ort.",
        "Improve what was unclear, and put the workflow in a shared place.",
      ),
    ],
    success: t(
      "Zwei Personen erreichen ein gutes Ergebnis, ohne nachzufragen.",
      "Two people get a good result without asking questions.",
    ),
    effort: "medium",
    weeks: 4,
    published: true,
  },
  {
    dimension: "execution",
    title: t("Einen Ablauf neu denken", "Rethink one workflow"),
    summary: t(
      "Fragt nicht, welchen Schritt KI schneller macht, sondern welche Schritte es noch braucht.",
      "Don't ask which step AI can speed up. Ask which steps are still needed.",
    ),
    goal: t(
      "Ein Ablauf hat weniger Schritte und Übergaben als vorher.",
      "One workflow has fewer steps and handovers than before.",
    ),
    steps: [
      t(
        "Zeichnet einen Ablauf mit allen Schritten und Wartezeiten auf.",
        "Draw one workflow with all its steps and waiting times.",
      ),
      t(
        "Beginnt beim Ergebnis: Was braucht es wirklich dafür?",
        "Start from the result: what does it really need?",
      ),
      t(
        "Entwerft den Ablauf neu und legt fest, wo ein Mensch entscheidet.",
        "Design the workflow again and define where a person decides.",
      ),
      t(
        "Lasst alten und neuen Ablauf zweimal nebeneinander laufen und vergleicht.",
        "Run the old and new workflow side by side twice, and compare.",
      ),
    ],
    success: t(
      "Der neue Ablauf braucht spürbar weniger Zeit bei mindestens gleicher Qualität.",
      "The new workflow takes noticeably less time at the same quality or better.",
    ),
    effort: "large",
    weeks: 6,
    published: true,
  },
  {
    dimension: "governance",
    title: t("KI-Regeln auf einer Seite", "AI rules on one page"),
    summary: t(
      "Schreibt auf eine Seite, welche Werkzeuge und Daten erlaubt sind, und testet sie im Alltag.",
      "Write one page about which tools and data are allowed, and test it in daily work.",
    ),
    goal: t(
      "Alle können in einer Minute klären, ob etwas erlaubt ist.",
      "Everyone can find out within a minute whether something is allowed.",
    ),
    steps: [
      t(
        "Listet auf, welche KI-Werkzeuge ihr heute wirklich nutzt.",
        "List the AI tools you really use today.",
      ),
      t(
        "Legt pro Werkzeug fest: frei, nur ohne personenbezogene Daten, nicht erlaubt.",
        "Decide for each tool: free to use, only without personal data, not allowed.",
      ),
      t("Nennt eine Person für Fragen und Ausnahmen.", "Name one person for questions and exceptions."),
      t(
        "Testet die Seite an zehn echten Fällen und ergänzt, was fehlt.",
        "Test the page on ten real cases and add what is missing.",
      ),
    ],
    success: t(
      "Bei neun von zehn Fällen ist die Antwort eindeutig.",
      "In nine out of ten cases, the answer is clear.",
    ),
    effort: "small",
    weeks: 3,
    published: true,
  },
  {
    dimension: "governance",
    title: t("Jeder Ablauf hat einen Namen", "Every workflow has a name on it"),
    summary: t(
      "Findet für jeden KI-Ablauf und jeden Agenten eine verantwortliche Person.",
      "Find a responsible person for every AI workflow and agent.",
    ),
    goal: t(
      "Es ist immer klar, wer prüft, ändert und stoppt.",
      "It is always clear who checks, changes and stops.",
    ),
    steps: [
      t(
        "Sammelt alle KI-Abläufe und Agenten in einer Liste.",
        "Collect all AI workflows and agents in one list.",
      ),
      t(
        "Tragt ein: verantwortliche Person, Zugriff auf Daten, wie man stoppt.",
        "Add: the responsible person, access to data, and how to stop it.",
      ),
      t(
        "Schaltet ab, wofür niemand verantwortlich sein will.",
        "Switch off what nobody wants to be responsible for.",
      ),
      t("Probiert bei einem Ablauf aus, ihn wirklich zu stoppen.", "Try actually stopping one workflow."),
    ],
    success: t(
      "Kein Ablauf ohne Namen, und das Stoppen hat funktioniert.",
      "No workflow without a name, and stopping one worked.",
    ),
    effort: "small",
    weeks: 2,
    published: true,
  },
  {
    dimension: "people",
    title: t("KI-Sprechstunde unter Kolleg*innen", "AI hour among colleagues"),
    summary: t(
      "Eine feste Stunde pro Woche, in der ihr an echten Aufgaben gemeinsam KI ausprobiert.",
      "A fixed hour each week to try AI together on real tasks.",
    ),
    goal: t("Alle haben Zeit und jemanden zum Fragen.", "Everyone has time and someone to ask."),
    steps: [
      t(
        "Blockt vier Wochen lang eine feste Stunde für alle.",
        "Block a fixed hour for everyone for four weeks.",
      ),
      t("Jede Person bringt eine eigene Aufgabe mit.", "Each person brings a task of their own."),
      t(
        "Arbeitet zu zweit und tauscht nach der Hälfte die Rollen.",
        "Work in pairs and switch roles halfway.",
      ),
      t(
        "Haltet am Ende eine Sache fest, die ihr weiter nutzt.",
        "At the end, note one thing you will keep using.",
      ),
    ],
    success: t(
      "Mindestens die Hälfte nutzt nach vier Wochen etwas Neues bei der Arbeit.",
      "After four weeks, at least half use something new at work.",
    ),
    effort: "small",
    weeks: 4,
    published: true,
  },
  {
    dimension: "people",
    title: t("Sorgen auf den Tisch", "Concerns on the table"),
    summary: t(
      "Sprecht offen darüber, was euch an KI stört, und klärt zwei Sorgen verbindlich.",
      "Talk openly about what bothers you about AI, and settle two concerns for good.",
    ),
    goal: t(
      "Vorbehalte sind bekannt und führen zu klaren Zusagen.",
      "Reservations are known and lead to clear commitments.",
    ),
    steps: [
      t(
        "Alle schreiben ohne Namen auf, was sie an KI beschäftigt.",
        "Everyone writes down what concerns them about AI, without names.",
      ),
      t(
        "Ordnet die Punkte und wählt die zwei wichtigsten.",
        "Sort the points and choose the two most important.",
      ),
      t(
        "Die Leitung gibt zu beiden eine klare Antwort oder Zusage.",
        "Leadership gives a clear answer or commitment on both.",
      ),
      t("Fragt nach einem Monat, ob sie eingehalten wurde.", "Ask after a month whether it was kept."),
    ],
    success: t(
      "Zu zwei Sorgen gibt es eine schriftliche, eingehaltene Zusage.",
      "Two concerns have a written commitment that was kept.",
    ),
    effort: "small",
    weeks: 5,
    published: true,
  },
  {
    dimension: "assets",
    title: t("Die zehn wichtigsten Fragen", "The ten most important questions"),
    summary: t(
      "Schreibt die Antworten auf zehn häufige Fragen so auf, dass Menschen und KI sie nutzen können.",
      "Write down the answers to ten frequent questions so that people and AI can use them.",
    ),
    goal: t(
      "Wissen liegt nicht mehr nur in Köpfen und privaten Chats.",
      "Knowledge no longer lives only in heads and private chats.",
    ),
    steps: [
      t(
        "Sammelt eine Woche lang Fragen, die immer wieder kommen.",
        "For a week, collect questions that keep coming up.",
      ),
      t(
        "Schreibt zu den zehn häufigsten eine kurze Antwort an einen gemeinsamen Ort.",
        "Write a short answer to the ten most frequent ones in a shared place.",
      ),
      t(
        "Nennt pro Antwort eine Person, die sie aktuell hält.",
        "Name one person per answer who keeps it current.",
      ),
      t(
        "Gebt den Text eurem KI-Assistenten und stellt ihm die zehn Fragen.",
        "Give the text to your AI assistant and ask it the ten questions.",
      ),
    ],
    success: t(
      "Der Assistent beantwortet neun von zehn Fragen richtig.",
      "The assistant answers nine out of ten questions correctly.",
    ),
    effort: "medium",
    weeks: 3,
    published: true,
  },
  {
    dimension: "assets",
    title: t("Besitzen, mieten oder teilen?", "Own, rent or share?"),
    summary: t(
      "Prüft eure wichtigsten Werkzeuge und Daten und trefft eine bewusste Entscheidung.",
      "Review your most important tools and data, and make a deliberate choice.",
    ),
    goal: t(
      "Euch gehört, was euch einzigartig macht. Den Rest mietet oder teilt ihr.",
      "You own what makes you unique. You rent or share the rest.",
    ),
    steps: [
      t(
        "Listet Werkzeuge, Daten und Wissen auf, ohne die ihr nicht arbeiten könnt.",
        "List the tools, data and knowledge you cannot work without.",
      ),
      t(
        "Fragt bei jedem: Macht es uns einzigartig? Ist es leicht zu ersetzen?",
        "Ask for each: does it make us unique? Is it easy to replace?",
      ),
      t(
        "Entscheidet: besitzen, mieten oder mit anderen teilen.",
        "Decide: own it, rent it or share it with others.",
      ),
      t(
        "Ändert eine Sache, die heute falsch zugeordnet ist.",
        "Change one thing that is in the wrong group today.",
      ),
    ],
    success: t(
      "Eine Änderung ist umgesetzt, nicht nur beschlossen.",
      "One change has been made, not just decided.",
    ),
    effort: "medium",
    weeks: 4,
    published: true,
  },
  {
    dimension: "adaptability",
    title: t("Zwei Wochen, eine Entscheidung", "Two weeks, one decision"),
    summary: t(
      "Testet eine Idee zwei Wochen lang und entscheidet danach: behalten, ändern oder beenden.",
      "Test one idea for two weeks, then decide: keep, change or stop.",
    ),
    goal: t(
      "Ihr lernt in Wochen statt in Monaten und zieht Folgen daraus.",
      "You learn in weeks instead of months, and act on it.",
    ),
    steps: [
      t(
        "Schreibt auf, was ihr erwartet und woran ihr es erkennt.",
        "Write down what you expect and how you will recognize it.",
      ),
      t("Legt den Tag der Entscheidung vorher fest.", "Set the day of the decision in advance."),
      t("Probiert die Idee mit wenigen Personen aus.", "Try the idea with a few people."),
      t(
        "Entscheidet am festen Tag und sagt allen, was sich ändert.",
        "Decide on that day and tell everyone what changes.",
      ),
    ],
    success: t(
      "Es gibt am festen Tag eine Entscheidung, auch wenn sie „beenden“ heißt.",
      "There is a decision on the set day, even if it is to stop.",
    ),
    effort: "small",
    weeks: 2,
    published: true,
  },
  {
    dimension: "adaptability",
    title: t("Doppelt so viel, halb so viel", "Twice as much, half as much"),
    summary: t(
      "Spielt durch, was passiert, wenn sich die Arbeit verdoppelt oder halbiert.",
      "Play through what happens when the workload doubles or halves.",
    ),
    goal: t("Ihr kennt den Engpass, bevor er euch trifft.", "You know the bottleneck before it hits you."),
    steps: [
      t("Wählt ein Angebot oder einen Ablauf.", "Choose one service or workflow."),
      t(
        "Fragt: Was bricht zuerst, wenn morgen doppelt so viele kommen?",
        "Ask: what breaks first if twice as many people come tomorrow?",
      ),
      t(
        "Fragt: Welche festen Kosten bleiben, wenn nur noch halb so viele kommen?",
        "Ask: which fixed costs remain if only half as many come?",
      ),
      t(
        "Behebt den ersten Engpass mit KI, Partnern oder einem einfacheren Ablauf.",
        "Fix the first bottleneck with AI, partners or a simpler workflow.",
      ),
    ],
    success: t(
      "Ein Engpass ist beseitigt, und ihr habt es mit mehr Arbeit getestet.",
      "One bottleneck is gone, and you have tested it with more work.",
    ),
    effort: "large",
    weeks: 6,
    published: true,
  },
  {
    dimension: "resilience",
    title: t("Anbieterwechsel für einen Tag", "Switch providers for a day"),
    summary: t(
      "Nutzt einen wichtigen KI-Ablauf einen Tag lang mit einem anderen Anbieter.",
      "Run one important AI workflow with another provider for a day.",
    ),
    goal: t("Ihr wisst, was euch an einen Anbieter bindet.", "You know what ties you to one provider."),
    steps: [
      t("Wählt einen Ablauf, der oft gebraucht wird.", "Choose a workflow that is used often."),
      t(
        "Übertragt Anweisung und Wissen zu einem anderen freigegebenen Anbieter.",
        "Move the instruction and knowledge to another approved provider.",
      ),
      t("Erledigt die Aufgaben eines Tages dort und vergleicht.", "Do one day's tasks there and compare."),
      t(
        "Notiert, was gefehlt hat, und legt es an einen Ort, der euch gehört.",
        "Note what was missing, and store it in a place you own.",
      ),
    ],
    success: t(
      "Der Wechsel gelingt beim nächsten Mal in unter einer Stunde.",
      "Next time, the switch takes less than an hour.",
    ),
    effort: "medium",
    weeks: 2,
    published: true,
  },
  {
    dimension: "resilience",
    title: t("Sichere Konten in einer Woche", "Secure accounts in a week"),
    summary: t(
      "Schützt alle wichtigen Konten mit einem zweiten Faktor oder einem Passkey.",
      "Protect every important account with a second factor or a passkey.",
    ),
    goal: t("Ein gestohlenes Passwort reicht nicht mehr aus.", "A stolen password is no longer enough."),
    steps: [
      t(
        "Listet die Konten auf, deren Verlust euch stoppen würde.",
        "List the accounts whose loss would stop you.",
      ),
      t(
        "Schaltet bei jedem den zweiten Faktor oder Passkeys ein.",
        "Turn on a second factor or passkeys for each.",
      ),
      t(
        "Klärt, wer hineinkommt, wenn eine Person ausfällt.",
        "Decide who can get in when a person is unavailable.",
      ),
      t(
        "Entfernt Zugänge von Personen, die nicht mehr da sind.",
        "Remove the access of people who have left.",
      ),
    ],
    success: t(
      "Alle Konten auf der Liste sind geschützt, und eine Vertretung hat sich testweise angemeldet.",
      "Every account on the list is protected, and a deputy has signed in as a test.",
    ),
    effort: "small",
    weeks: 1,
    published: true,
  },
];
