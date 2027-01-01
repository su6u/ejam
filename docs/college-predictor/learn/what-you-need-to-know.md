# What you need to know

The predictor matches a profile to seat pools, so a wrong category or quota scores the wrong rows. Each answer below is what to have ready before clicking Predict.

## Before opening the tool

| input | what to enter |
| --- | --- |
| counselling rank | the integer from the official rank list, never the percentile or the marks |
| category and gender | the seat pool the counselling portal uses, OPEN, EWS, OBC-NCL, SC or ST, and gender-neutral or female-only where it applies |
| quota and home state | for JEE Main and CSAB, OS and HS need the domicile home state and AI does not, the default is OS |
| counselling body | JoSAA or CSAB, which have separate histories and separate indexes |

Pick the quota you will fill choices under. HS seats are for students domiciled in the institute's state, OS seats are for everyone else, and AI ignores the home state.

## Exams and institute types

JEE Main with JoSAA covers NITs, IIITs and the other centrally funded institutes. JoSAA documents call the last group GFTI, and the index and the UI badge call it CFI. They are the same seats.

JEE Main with CSAB uses its own index, built from CSAB cutoffs and the final JoSAA cutoffs of the same programs. CSAB fills seats that JoSAA left vacant, and its cutoffs usually sit at higher rank numbers because the strongest candidates already hold JoSAA seats. There are no IITs in CSAB.

JEE Advanced covers IITs only, on the All India quota. Category and gender still pick the seat pool.

MHT-CET covers Maharashtra CAP rounds. Its inputs follow the 2026 CAP rules (candidature type, category, home university, ladies-seat eligibility and the certificates for EWS, TFWS, orphan, PwD and minority seats). A student is scored against every seat pool those rules make them eligible for.

## Two kinds of EWS

| mechanism | what it does |
| --- | --- |
| Gen-EWS in the category list | predicts against the EWS seat pools, the normal path for a student applying under EWS |
| `ews=true` in a JEE link | runs a second pass on EWS seat pools for a General student weighing an EWS certificate |

Both assume the student really qualifies for EWS at counselling, and the second pass shows that caveat.

## Female candidates

JoSAA considers a female candidate for the gender-neutral seats and for the female-only supernumerary seats of a program. So the chance on a female-only row is the larger of the two pools' chances, and the closing rank shown is the larger of the two predictions. A female student does not need to search the gender-neutral rows separately.
