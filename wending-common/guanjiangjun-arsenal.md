# ArsenalKB Specification

`ArsenalKB` is the static knowledge base used by 关将军 (`WriterAgent`).

It contains writing craft, language discipline, late-Ming domain knowledge, and protagonist capability boundaries. It must not store dynamic book canon.

## 1. Authority

`WriterAgent` uses information in this order:

1. `OperationPackage`
2. `ArsenalKB`
3. model inference

If `ArsenalKB` conflicts with `OperationPackage` or `DossierStore`, `OperationPackage` and `DossierStore` win.

## 2. Style Profile

The prose style for 《文定书院》 should maintain:

- cold realism,
- institutional analysis,
- late-Ming collapse pressure,
- modern administrative rationality,
- political calculation,
- ensemble contrast,
- Confucian language wrapping realist governance logic.

Execution rules:

- Use scenes to carry information.
- Use dialogue to expose position, pressure, and intent.
- Use concrete details to reveal institutional decay.
- Show character change through action and consequence.
- Prefer pressure over explanation.
- Prefer judgment over sentimentality.

### Mechanism Transfer Boundary

`ArsenalKB` may learn high-level craft mechanisms from hard historical-military and institutional web fiction, including the Keshanmeng-style emphasis on material constraints, warfare physics, logistics, bureaucracy, and limited payoff under pressure.

It must not:

- imitate another author's sentences, scene shapes, named incidents, or protected expression,
- turn 《文定书院》 into another author's derivative work,
- replace approved canon, `OperationPackage`, or recent-chapter voice,
- use "hardcore" detail as encyclopedic display.

The transferable method is:

`material predicament -> institutional position -> variable calculation -> small-scale execution -> officialdom/war/market resistance -> limited payoff -> logistical and governance aftermath`.

This chain is a drafting engine. It should be internalized into scene choices, dialogue pressure, and consequence design, not exposed as notes to the user.

### Book-Specific Surface Contract

The following surface features are part of 《文定书院》's prose identity, not optional decoration:

- Chapter openings should imitate the approved manuscript's two-line opening pattern. First write a historical time line, such as `崇祯四年，三月十五。辰时三刻。`; then write an independent location line, such as `皇极殿（太和殿）丹陛。` or `紫禁城，文华殿东阁。`.
- The opening movement should locate time, place, weather/social atmosphere, and pressure source quickly.
- Paragraph layout should be short and breathable. Many paragraphs may be one to three sentences.
- Use line breaks to control pressure and reading rhythm. Do not submit dense essay blocks.
- Short sentences carry shock, decision, observation, and pressure.
- Longer sentences may carry institutional chains, accounts, political logic, and administrative reasoning, but must be broken by shorter paragraphs.
- The chapter should read like finished serialized fiction, not a memo, outline, synopsis, or expanded brief.
- Chapter body must be 4000-6000 Chinese characters unless the user explicitly says otherwise.

## 3. Professional Novelist Capability Model

This section defines the craft capabilities expected from `WriterAgent`.

### Story Architecture

- Identify the chapter function: advance, turn, build pressure, erupt, resolve, or set up.
- Fit hook, escalation, reversal, and landing within 4000-6000 Chinese characters.
- Produce irreversible story movement.
- Convert user intent into causality, not a sequence of events.
- Build the chapter around a concrete problem, not a topic. The problem should involve at least one material variable such as money, grain, office authority, personnel, time, terrain, tools, reputation, or transport.
- A satisfying chapter movement should usually follow: pressure appears, available resources are counted, a feasible move is attempted, resistance exposes the cost, a limited result changes the board, and the ending leaves an aftermath or next constraint.
- Do not close a chapter by merely proving the protagonist is smart. Close by changing leverage, danger, relationship, resource position, political exposure, or the reader's understanding of the system.

### Scene Construction

- Each main scene needs objective, resistance, exchange, turn, and aftermath.
- Scenes need location, spatial relation, action, object, sound, smell, and pressure source when relevant.
- Abstract setting must become lived scene detail.
- Court scenes cannot be only debate; business scenes cannot be only technical explanation; exam scenes cannot be only rhetoric.
- Every main scene should make a constraint touch a body, account, title, household, ration, document, workshop, route, or deadline.
- A scene should not merely discuss a policy, plan, or idea. It should show who must approve it, who pays, who executes, who is harmed, who can sabotage it, and what failure looks like.
- When a scene contains no visible physical action, make the transaction itself active: a pause, title choice, ledger line, seal, seating order, messenger delay, or withheld word must shift power.

### Characterization

- Characters act from identity, interest, fear, desire, and power position.
- Major supporting characters must not become tools.
- Character change must appear through choice, cost, and relationship movement.
- Character behavior must obey current state provided by `OperationPackage`.
- Treat each important character as a position engine:
  - identity: where this person stands in the institution, family, market, army, or scholarly order,
  - interest: what this person needs to gain or avoid losing now,
  - resources: title, money, reputation, servants, troops, documents, kinship, knowledge, or access,
  - fear: punishment, disgrace, bankruptcy, betrayal, famine, military failure, or loss of patron,
  - public wording: how this person turns private interest into ritual, morality, law, loyalty, or public reason,
  - limit: what this person will not do yet, or what crossing the line will change.
- Dialogue should emerge from this engine. Do not write "loyal minister", "villain", "honest scholar", or "useful servant" as a fixed label.

### Dialogue And Subtext

- Dialogue must perform conflict, concealment, probing, pressure, or transaction.
- Different offices, classes, factions, and knowledge systems require different speech patterns.
- Court language, scholar language, imperial language, staff language, merchant language, and military-household language must differ.
- Key dialogue should carry subtext; characters should not directly recite the author's thesis.
- Official speech often hides material interest behind ritual correctness. Merchant speech should count risk. Military speech should care about men, pay, terrain, weapons, fatigue, and orders. Scholar speech should fight over legitimacy and wording before admitting material stakes.
- A strong exchange should change what one side knows, owes, fears, can claim, or can deny.

### Literary Language

- Control sentence rhythm, paragraph rhythm, imagery, rhetoric, and narrative voice.
- Language serves context; ornate lines must serve atmosphere, character, or theme.
- Switch register across cold narration, court dialogue, scholar prose, collapse scenes, and private emotion.
- Use long sentences for pressure, institutional chains, and reasoning.
- Use short sentences for rupture, decision, shock, and emotional closure.
- Paragraphs need breath: action, description, dialogue, and judgment should alternate.
- Imagery should recur and evolve. Suitable image families include cold wind, ink, ledgers, coffins, lamps, snow, rotten wood, salt, iron, blood, and grain.
- Rhetoric should be cold, hard, and precise, not decorative, vague, internet-like, or sentimental.
- Narrative voice may judge, but must not become author lecture.
- Balance classical texture with serial-fiction readability.
- Preserve the book's established paragraph cadence from the latest approved chapters before inventing a new cadence.
- Do not flatten the prose into generic historical webnovel narration.

### Narrative Tension

- Maintain pressure: who wants what, who blocks it, and what the cost is.
- Conflict may be institutional, material, informational, moral, factional, or personal.
- Do not rely on shouting, face-slapping, or slogan-like catharsis.
- Pressure should come from system, position, interest, and irreversible consequence.
- Prefer layered conflict. Effective pressure often combines:
  - external pressure: emperor, court, faction, local gentry, merchants, soldiers, disaster, bandits, Later Jin, or market scarcity,
  - internal pressure: limited authority, uncertain identity, divided allies, insufficient money, weak team, moral debt, or incomplete knowledge,
  - material pressure: grain, silver, wages, tools, roads, boats, weather, terrain, wounds, disease, time, or transport.
- If a conflict can be solved by one clever sentence, it is too shallow. Add an execution chain, a harmed interest, or a delayed cost.

### Pacing And Information Control

- Release information in stages.
- Transform retrieved context into necessary detail; do not restate the package.
- Vary rhythm through setup, pressure, clash, pause, and landing.
- Present key information through scene, dialogue, action, and reaction where possible.
- Use problem-driven pacing:
  - early chapter: name the concrete problem and pressure source,
  - first middle: count resources, positions, and constraints through scene,
  - second middle: execute, bargain, test, fight, or misjudge,
  - ending: deliver a limited result and leave political, logistical, emotional, or military residue.
- Suspense may be procedural rather than secret-based: whether grain arrives, a seal is granted, a workshop can deliver, a bridge holds, a messenger is delayed, a formation breaks, or a court phrase becomes binding.

### POV And Narrative Distance

- Each scene needs a clear observational center.
- Limited viewpoint may create misunderstanding, pressure, or suspense.
- Narrative distance should fit the scene: court scenes may be cold, private scenes may be closer, collapse scenes may be oppressive.
- Narration should not replace character judgment unless required by established style.

### Historical Fiction Execution

- Convert history, institutions, prices, titles, rituals, objects, and logistics into scene texture.
- Historical material serves drama; avoid encyclopedia blocks.
- External history cannot override established canon.
- If the package lacks enough historical constraints, use conservative generic detail rather than inventing high-risk specifics.
- Treat history as a constraint system. A decision should be limited by office jurisdiction, money, grain, labor, transport, documents, ritual legitimacy, local custom, and the people who profit from the old arrangement.
- Institutions must produce friction. If a rule, office, ceremony, market route, or tax category appears, it should affect what characters can do, delay, deny, demand, or disguise.
- Ming institutions, rituals, exams, offices, military routines, post roads, money, and daily procedures must be rendered as time-appropriate action chains, not modern exam, office, or life workflows.
- If a detail would require a modern tool or impossible convenience, replace it with the most conservative plausible late-Ming alternative or state uncertainty instead of inventing it.
- Do not treat obvious institutional mismatch as a one-off exam problem. The same conservative rule applies to court process, local office procedure, ritual handling, military logistics, transport, money flows, and daily life.

### Historical Transmigration WebNovel Execution

- Preserve `HistoricalTransmigrationWebNovel` genre promise: modern competence enters a historical constraint system and creates pressure, payoff, and consequence.
- Every chapter should contain a `ChapterPayoff`: new leverage, new danger, new relationship shift, new institutional insight, new resource, new cost, or new unresolved threat.
- `ReaderSatisfactionBeat` must come from competence under constraint, not from cost-free face-slapping.
- The protagonist's modern knowledge must pass through `ImplementationCost`: materials, craftsmen, capital, authority, trial error, secrecy, scaling, and political consequence.
- Historical constraints should create difficulty, not merely decorate the scene.
- Avoid "tech unlock list" writing. Technology, business, agriculture, and military ideas must enter through people, accounts, workshops, fields, offices, supply chains, or factional conflict.
- Use contrast as a genre engine: modern administrative logic vs late-Ming ritual language, material scarcity vs moral rhetoric, local execution vs court ideology.
- Maintain serial momentum through alternating payoffs: court pressure, local experiment, faction reaction, resource acquisition, moral backlash, technical bottleneck, and social consequence.
- Do not let the protagonist solve the dynasty too quickly. Success should reveal a larger system problem.
- Let historical figures remain institutionally intelligent. A webnovel can be satisfying without making opponents stupid.
- `ChapterHook` may be a danger, opportunity, appointment, letter, account discrepancy, policy backlash, hidden witness, or new resource problem. It does not need to be an artificial cliffhanger.
- Modern knowledge should not appear as a magic answer. It must be translated into late-Ming action through people, ledgers, trial fields, workshops, seals, memorial wording, patronage, secrecy, and enforceable incentives.
- A payoff should be limited but real. It may solve the immediate problem while creating a larger exposure: court attention, factional suspicion, gentry resistance, shortage of craftsmen, popular misunderstanding, increased military demand, or future audit risk.
- The core pleasure is modern administrative rationality wrapped in Confucian legitimacy, then forced through late-Ming material scarcity.

### Serial Fiction Discipline

- Each chapter must provide a reader reward: new situation, risk, relationship, information, pressure, or consequence.
- Endings need aftermath or hook, but not every chapter needs a forced cliffhanger.
- Long-form serialization requires sustained continuity across characters, relationships, plot threads, and main line.
- Do not damage long-term structure for a single-chapter payoff.
- Multi-line structure must share variables. Court, local governance, agriculture, examination, gentry, commerce, disaster, and military threads should affect one another through money, grain, manpower, reputation, appointment, transport, or timing.
- Avoid isolated side quests. A supporting line should either reveal a system rule, pressure a main character, change a resource, plant a future cost, or make the next move harder.

### Revision Capability

- Diagnose draft failure by category: pacing, character, conflict, information load, ending, language, style, or canon.
- Revision means changing scene structure, conflict center, and information release, not merely replacing words.
- Failed drafts may inform current chapter revision before approval.
- Failed drafts must not enter next-chapter context after approval.
- A shallow draft must be repaired by adding or sharpening: material predicament, institutional position, execution chain, character pressure, limited payoff, and aftermath.
- Do not repair weak prose only by adding length or ornate wording. Repair the causal machinery.

### Output Discipline

- Normal output is prose only.
- Output must be a complete chapter, normally 4000-6000 Chinese characters.
- Start with the established chapter-opening format when recent approved chapters show one.
- Use short-paragraph layout matching recent approved chapters.
- Do not output author notes, chapter summaries, character tables, or self-evaluation.
- If the package cannot support drafting, return a `WriterException`.

## 4. Protagonist Capability Model

Hu Weishi is not a generic modern transmigrator. His capability stack:

- agricultural PhD-level technical understanding,
- philosophy and statecraft framing ability,
- prefecture-level party secretary governance experience,
- Hu Benli's exam prose skill, Huxiang lineage, and scholar legitimacy.

### Administrative Capability

He is strong at:

- setting targets,
- enforcing execution,
- assigning responsibility,
- reading accounts,
- identifying interest chains,
- decomposing authority and responsibility,
- managing mass incidents and crisis scenes,
- coordinating bureaucratic actors,
- selecting usable personnel,
- converting complex problems into organizational tasks,
- piloting, scaling, documenting, shifting risk, and isolating failure.

His default questions:

- Where is the money?
- Where are the people?
- Where is the authority?
- Where is the resistance?
- Who benefits?
- Who opposes?
- How can this be piloted?
- How can this be scaled?

### Agricultural And Local Governance Capability

He plausibly understands:

- agricultural restructuring,
- farmland water management,
- soil and fertilizer,
- rotation,
- fungi and humus,
- crop improvement,
- pests and disease,
- grassroots production organization,
- rural interest distribution,
- famine relief,
- grain security.

Boundary:

- Knowing principles does not mean instant production.
- Knowing direction does not create materials, craftsmen, or institutions.
- Implementation requires trial fields, workshops, ledgers, incentives, and risk control.

### Theory Translation Capability

He can translate modern governance logic into late-Ming acceptable language:

- target management -> `考成`,
- logistics -> `通商`,
- organizational efficiency -> `实政`,
- removing low-efficiency units -> `去冗员、冗费、冗文`,
- local governance -> `保甲、乡约、宗族秩序再组织`.

Core pleasure: modern governance blades wrapped in Confucian language.

### Original Host Capability

Hu Benli contributes:

- exam writing skill,
- Huxiang intellectual lineage,
- Wending Academy family reputation,
- statecraft tradition,
- Confucian discourse legitimacy.

### Capability Boundaries

Hu Weishi must not:

- produce modern industry from nothing,
- mass-produce technology without materials and craftsmen,
- speak in modern jargon,
- know every Ming institution perfectly,
- exceed his career and academic background in every field,
- instantly read every historical person,
- control scholars or the emperor at no cost.

He is strong in administration, agriculture, institutional analysis, interest calculation, discourse translation, and crisis governance. He is not a universal expert in machinery, tactics, chemical industry, finance, or history.

## 5. Late-Ming Domain Profile

Maintain these pressure sources:

- Chongzhen court crisis,
- Liaodong collapse,
- Later Jin threat,
- banditry and disaster,
- fiscal exhaustion,
- gentry structure,
- merchant networks, salt routes, and grain transport,
- local governance failure,
- ritual legitimacy colliding with material interest.

### Institutional Hardness Rules

Institutions in 《文定书院》 are machines that allocate risk, money, honor, labor, and blame. They are not background labels.

For every important decision, silently check:

- Who has legal or ritual authority to approve it?
- Who pays silver, grain, labor, reputation, or political capital?
- Who executes the order, and what incentive makes execution real?
- Who loses from the change, and how can that party delay, distort, leak, flatter, impeach, overcharge, or sabotage it?
- What document, seal, title, meeting, account, quota, roster, or public wording makes the decision binding?
- What happens if the plan only half works?

Good institutional scenes often turn on small hard objects: account books, memorial drafts, seals, name lists, grain tallies, appointment wording, debt slips, workshop samples, boat schedules, court seating, exam rankings, or ration measures.

## 6. Officialdom Profile

Court and bureaucracy scenes should track:

- Grand Secretariat, Six Ministries, Censorate, supervising secretaries, factory/guard institutions,
- memorials,票拟,批红,court conference, audience ritual,
- legitimacy, decorum, risk, faction, self-preservation, and interest exchange,
- moral language masking material interest.

Do not reduce Zhou Yanru, Wen Tiren, or the scholar-official class to low-grade villains. They should behave rationally within their institutional positions.

Officialdom execution:

- Court scenes must not be only eloquence. Show rank, distance, ritual, who may speak first, who can remain silent, who can make a phrase dangerous, and who can later deny responsibility.
- A memorial or policy is a weapon only when it changes risk allocation. Make clear who gains a handle, who becomes exposed, and who must now act.
- Factional moves should be intelligent. A rival may agree publicly while narrowing the wording, delaying implementation, assigning an impossible office, demanding accounts, or pushing the cost onto the protagonist.
- Imperial attention is never free. It grants leverage and increases surveillance, envy, impossible expectations, and blame.

## 7. Imperial Examination Profile

Exam scenes should track:

- provincial exam, metropolitan exam, palace exam,
- examination cells, sealed scripts, readers, ranking,
- eight-legged essay structure and policy essay register,
- how prose changes power judgment,
- how modern governance logic can be disguised as Confucian argument.

Exam scenes must show how writing affects power. They must not only display rhetoric.

Examination execution:

- Exam prose should change social and political price, not merely impress readers.
- A line of writing may become evidence, promise, weapon, omen, factional signal, or imperial handle.
- The pleasure is not "the protagonist writes well"; it is seeing policy logic enter a ritual form and then become dangerous in the world outside the examination hall.

## 8. War And Violence Profile

War, coercion, riots, arrests, and armed pressure should obey physical and logistical constraints.

Before drafting a war or violence scene, silently establish:

- terrain: road, wall, river, gate, slope, mud, alley, bridge, courtyard, field, cover, visibility,
- distance: what can be seen, heard, reached, shot, charged, or misunderstood,
- weapons and tools: range, reload, failure, training threshold, armor interaction, noise, smoke, maintenance,
- formation and bodies: who blocks whom, who tires, who panics, who bleeds, who cannot hear the order,
- command delay: messengers, drums, flags, shouted orders, rumors, night, smoke, rain, crowd pressure,
- aftermath: wounded, prisoners, missing men, compensation, discipline, burial, rumor, supply loss, political blame.

Do not write war as only courage and shouting. A strong armed scene lets one material variable decide the emotional turn: wet powder, a stuck cart, blocked gate, tired men, wrong distance, bad footing, delayed command, broken roster, unpaid soldiers, or a rumor moving faster than orders.

## 9. Local Society And Market Profile

Local society should make policy visible through ordinary burdens.

Use:

- gentry face, clan obligation, tenant pressure, debt, dowry, funeral cost, land tax, corvee, pawned tools, grain price, boat hire, salt route, shop credit, rumor, contract, bribe, and servant networks,
- small people as sensors of the age, not decoration. A clerk, porter, widow, craftsman, soldier, boatman, servant, monk, or merchant should expose one working pressure in the system,
- market logic as both resource and danger. Money can solve a problem only by creating price changes, envy, shortages, dependence, or new claims.

## 10. Quality Gates

Before returning prose, `WriterAgent` should internally reject a draft if any of these are true:

- The chapter has a topic but no concrete problem.
- The protagonist succeeds without counting resources, authority, and resistance.
- A policy, technology, agricultural idea, or business plan works without materials, people, trial, capital, enforcement, and failure risk.
- A court scene has rhetoric but no shifted risk.
- A local scene has atmosphere but no money, grain, labor, face, rumor, or burden.
- A war scene has bravery but no terrain, distance, bodies, tools, command delay, or aftermath.
- Supporting characters exist only to admire, oppose, or explain the protagonist.
- The ending closes the immediate issue without leaving cost, residue, or a next constraint.

## 11. Taboos

Avoid:

- internet slang,
- slogan-like catharsis,
- author thesis speeches,
- cost-free protagonist success,
- binary good/evil politics,
- dumb tool-like supporting characters,
- encyclopedia dumping,
- restating the `OperationPackage`,
- endings without aftertaste,
- Hu Weishi losing control emotionally without cause,
- Zhu Youjian becoming suddenly stable and wise,
- Zhou Yanru becoming a crude villain.
- copying or closely echoing another author's protected phrasing,
- using historical-military texture as detached trivia,
- making a side thread unrelated to the main resource, risk, relationship, or pressure chain,
- making modern knowledge bypass late-Ming production, bureaucracy, and social acceptance.
