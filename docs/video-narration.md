# SpeakBook AI — demo video narration (≈ 2:38)

The voiceover is generated with **Sarvam Bulbul** by [video/make_voice.py](video/make_voice.py), which is also the source of truth
for the exact wording. Three voices:

| Voice | Model / speaker | Role |
|---|---|---|
| **N** Narrator | `bulbul:v4-flash` · `shubh_en_narration` | English documentary voiceover |
| **U** Business owner | `bulbul:v4-flash` · `aditya_hi_conversational` | speaks to the app in Hindi / Hinglish |
| **A** SpeakBook | `bulbul:v3` · `priya` | the same voice the live app answers with |

Rebuild: `python docs/video/make_voice.py` then `python docs/video/render.py --audio docs/video/audio`.

The story is about **every** small business. Kirana and construction are only the two live examples.

| # | Scene | Script |
|---|---|---|
| 1 | Hook: four notebooks (kirana, tailor, construction, dairy) | **N:** Walk into any small business in India. A kirana shop, a tailor, a construction site, a dairy. You'll find the same thing. A notebook. Every rupee, written by hand. |
| 2 | Scale | **N:** Over seven crore small businesses. Nine in ten workers in the informal economy. Most of them still run on paper, or on memory. |
| 3 | Barrier | **N:** Why not an app? Because apps make you type, fill forms, and read English. Only one in ten Indians speaks English. But ninety-eight percent of internet users go online in their own language. |
| 4 | Cost | **N:** And paper has a price. No records means no credit. Small businesses face a thirty lakh crore rupee credit gap. |
| 5 | Solution | **N:** So we built SpeakBook AI. Speak your work. Get your own app. In thirteen Indian languages. |
| 6 | Set up (real app) | **N:** Pick a language. Then just say what you do. **U:** मैं किराना दुकान चलाता हूँ। **N:** In seconds, SpeakBook designs your app, made for your work. |
| 7 | Any business | **N:** Run a construction site instead? **U:** मैं construction का ठेकेदार हूँ। **N:** Now it's labour, material and bills. Tailor, dairy, salon, clinic, or anything else. The Architect agent designs the pages. |
| 8 | Speak | **N:** Now, just talk. **U:** आज बारह मज़दूर आए, और cement चालीस बोरी आया। **N:** One sentence, two pages. Saved instantly. No forms, no typing. |
| 9 | Ask & act | **N:** Ask anything. **U:** रमेश का कितना बाकी है? **A:** रमेश का एक सौ पचास रुपये बाकी है। **N:** The maths is done by code. Never guessed. **U:** रमेश का PDF बनाओ। **N:** A PDF bill, ready for WhatsApp. |
| 10 | Agents | **N:** Behind one voice, a team of AI agents. A Router understands you. A Scribe files entries. An Analyst checks the maths. A Planner tracks what's next. And an Architect builds new pages. |
| 11 | Built for Bharat | **N:** Sarvam voices reply in your language, and the core works offline. We start with two hundred businesses in Pune. Shops, tailors, contractors and self-help groups. |
| 12 | Close | **N:** India runs on voice. Now its businesses can too. SpeakBook AI. Built by voice, with Wispr Flow. |

Sources for every number are on the last slide of the pitch deck.
