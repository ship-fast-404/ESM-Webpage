# Additional synthetic EMRs

Twenty synthetic patients for the Evaluation Lab's **Upload your own pair** option. Every record is synthetic;
nothing is derived from a real patient. They are not from the white paper and have no published reference score.

Each folder holds one pair: `ground_truth.json` (the clinician's record) and `ai_generated.json`
(the AI-generated record, with the errors described below). Upload the two files together.

The last column is what this implementation of ESM v1.3 computes for the pair. "Not comparable" means the pair is
deliberately built to be refused before scoring.

| Folder | Patient | What the AI-generated record gets wrong | Result |
| --- | --- | --- | --- |
| `EMR-01_polycystic-ovary-syndrome` | Polycystic ovary syndrome (F, 27 y) | Identical clinical content; only the internal record ids differ. | P 1.000 · R 1.000 · ESM 1.000 |
| `EMR-02_tension-headache` | Tension headache (M, 38 y) | Entries in a different order, and the headache coded more generally (accepted). | P 1.000 · R 1.000 · ESM 1.000 |
| `EMR-03_pulmonary-tuberculosis` | Pulmonary tuberculosis (M, 33 y) | One of the four anti-tuberculosis medicines (ethambutol) is missed. | P 1.000 · R 0.908 · ESM 0.952 |
| `EMR-04_malaria` | Malaria (F, 22 y) | Chloroquine written as 25 mg instead of 250 mg, and paracetamol once a day instead of three times. | P 0.955 · R 0.955 · ESM 0.955 |
| `EMR-05_osteoporosis` | Osteoporosis (F, 69 y) | A vitamin D test that the clinician did not order is added. | P 0.953 · R 1.000 · ESM 0.976 |
| `EMR-06_vertigo` | Vertigo (F, 57 y) | Type 2 diabetes is filed under Chief complaints instead of Medical history. | P 0.876 · R 0.904 · ESM 0.890 |
| `EMR-07_typhoid-fever` | Typhoid fever (M, 17 y) | A different antibiotic is prescribed: ciprofloxacin instead of cefixime. | P 0.887 · R 0.887 · ESM 0.887 |
| `EMR-08_eczema` | Eczema (F, 12 y) | Peanut allergy marked inactive and its risk lowered from high to low. | P 0.962 · R 0.962 · ESM 0.962 |
| `EMR-09_kidney-stone` | Kidney stone (M, 40 y) | The Investigation advice Section is absent, so the two records cannot be compared. | Not comparable (B6) |
| `EMR-10_parkinson-s-disease` | Parkinson's disease (M, 71 y) | Amlodipine, a medicine the patient already takes, is left out. | P 1.000 · R 0.862 · ESM 0.926 |
| `EMR-11_peptic-ulcer` | Peptic ulcer (M, 49 y) | Clarithromycin missed, omeprazole dose doubled, and a nausea complaint fabricated. | P 0.866 · R 0.866 · ESM 0.866 |
| `EMR-12_diabetic-foot-infection` | Diabetic foot infection (F, 63 y) | The cefalexin prescription appears twice. | P 0.914 · R 1.000 · ESM 0.955 |
| `EMR-13_vitamin-b12-deficiency` | Vitamin B12 deficiency (F, 54 y) | The cyanocobalamin instruction left empty, and the low haemoglobin flag dropped. | P 1.000 · R 0.947 · ESM 0.973 |
| `EMR-14_red-itchy-eyes` | Red, itchy eyes (M, 15 y) | Conjunctivitis coded more specifically than the clinician recorded (not accepted), and a 'normal' flag added to the temperature. | P 0.816 · R 0.816 · ESM 0.816 |
| `EMR-15_diabetes-in-pregnancy` | Diabetes in pregnancy (F, 31 y) | Metformin 500 mg written as 0.5 g, and fasting glucose written as 6.6 mmol/L instead of 118 mg/dL (units are compared as recorded). | P 0.949 · R 0.949 · ESM 0.949 |
| `EMR-16_childhood-tonsillitis` | Childhood tonsillitis (F, 8 y) | Sulfonamide allergy dropped while the Allergies Section is kept empty. | P 1.000 · R 0.934 · ESM 0.966 |
| `EMR-17_fatty-liver-and-obesity` | Fatty liver and obesity (M, 46 y) | Entries in a different order, and the rosuvastatin frequency written as text instead of structured timing. | P 1.000 · R 1.000 · ESM 1.000 |
| `EMR-18_scabies` | Scabies (M, 10 y) | The itching complaint is written as free text with no code, so it cannot be matched. | P 0.858 · R 0.858 · ESM 0.858 |
| `EMR-19_stroke-follow-up` | Stroke follow-up (F, 65 y) | The Investigation advice Section points to a test order that is not in the file, so the two records cannot be compared. | Not comparable (B3) |
| `EMR-20_irritable-bowel-syndrome` | Irritable bowel syndrome (F, 35 y) | The AI-generated file is cut off half-way, so it cannot be read. | Not comparable (B1) |

The SNOMED CT codes were written from memory and are marked `unverified` in the terminology subset
(`backend/app/config/terminology/snomed_subset.json`). Check them against an official release before any real use.

Regenerate with `python3 synthetic_dataset/build_dataset.py`.
