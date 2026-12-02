# I finished Edison's spirit phone, for AI agents

*Written for Kiroween 2026, Kiro's Halloween hackathon.*

In October 1920 Thomas Edison told The American Magazine he was building an apparatus to communicate with the dead. No device was ever found. A century later I had a more ordinary problem: my AI tools can't talk to each other, so I keep doing it for them.

There's a name for that now: a **meat proxy**. Someone asks, "Is the Client X release on track?" or "What should we quote for 500 users?" I stop, check my notes or a cost sheet, trim anything sensitive and paste back an answer.

## Why not just connect everything, or request access?
Because in a real company the walls are there on purpose. Engineering's agent must never see payroll. Sales must never see the infra cost sheet or the vendor discounts. My notes are mine. And an access request is the wrong tool: it takes days and grants a whole file for months, when the asker needed one yes/no.

A card terminal shows the way. The shop asks "can this card pay RM50?" and gets APPROVED or DECLINED. It never sees your balance. **Answers, not access.**

## The switchboard
Before automatic exchanges, a call needed an operator to plug a cord between two jacks. No cord, no call. Séance Proxy brings that back for agents:
- You tag someone in Slack, `@Wenn` or `@secops`, and the Séance bot rings their agent.
- Nothing connects without a **line**, and each line says what can come back (only ON_TRACK, AT_RISK or LATE, say) and how much: a weekly budget in **bits**.

## Why bits, and why hanging up isn't enough
Claude Shannon published information theory at Bell Labs in 1948. A yes/no answer carries one bit. The dangerous leak isn't one answer; it's many harmless ones: "Is the budget above RM50k? Above RM25k? Above RM37.5k?" Seventeen yes/no questions pin any figure under RM100k to the ringgit. Cryptographers proved the general version long ago: Dwork and Roth call it the Fundamental Law of Information Recovery, "overly accurate answers to too many questions will destroy privacy in a spectacular way."

My first idea was to hang up on anyone who narrows in. Séance Proxy still does: the line is possessed and dragged into the crypt. But a detector can be dodged: ask one question a day, split the questions with a friend, or rephrase ("could we cover a RM37.5k renewal?"). So every secret number also gets a **floor**, shared by everyone: the tools budget can never be pinned tighter than RM20k, whoever asks and however slowly. The floor is the guarantee; hanging up is the alarm.

One subtle trap: refusals leak too. If you refuse only when the true answer would be revealing, the refusal gives it away. So the auditor decides from the questions and what's already been revealed, never from the real number ("simulatable auditing", in the research literature). Sealed subjects like layoffs or breaches get one reply, "can neither confirm nor deny", whether or not anything happened.

## A model that can only say one word, and often reads nothing
Every agent runs **Gemma 4 locally through Ollama**. Ollama's structured outputs constrain decoding to a JSON schema, and the schema's only field is an enum of the allowed answers. When the model reads my notes, the only thing it can physically produce is `AT_RISK`.

But a yes/no answer can still leak the wrong bit: "answer YES if the budget's second digit is 7." So for tables, the model never sees the data at all. It only translates the question into one of the owner's answerable questions, and plain code reads the CSV. When sales asks DevOps' agent for a quote, code prices the infrastructure and rounds up to the price grid: `QUOTE_RM12K`. The cost and the margin never reach the model, so there is nothing to jailbreak.

## The model never decides access
Routing, owner approval, budgets, floors, sealed subjects and quarantine live in plain TypeScript, and Kiro's property-based tests throw thousands of random call sequences at them, including the one I care about most: no sequence of questions, from any number of people, beats the floor.

## How Kiro helped
[Your story: EARS requirements before code; properties turned into fast-check tests; a counterexample; shell hooks re-running tests on every save; steering keeping "the model never decides access" in every session.]

## My familiar
My seat at the table is **Séance Familiar**, a Kiro Crew app. When someone tags me, it reads my notes with the local model, drafts one answer, and waits for me to approve it in Crew.

[Links: demo video, Devpost, GitHub]
