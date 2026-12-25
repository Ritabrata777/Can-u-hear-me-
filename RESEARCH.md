# can u hear me? | Experimental protocol and interpretation

**Protocol CUHM 0.1 · Synthetic benchmark**

The [reference results](#reference-results) report held-out classification. The descriptive figures use training examples only.

## 1. Research question

How does temporal energy aggregation affect the ability to classify an intended burst count and a separate artificial carrier band from the same observation?

A data recipient sees one released representation per family. During development, the recipient has access to synthetic labeled training examples from the same generator. The sensitive proxy is a binary frequency band with no link to an individual. Utility is a three-class count. Evaluate each target separately. Keep seed, family ID, label order, split metadata, timestamps and clean references out of both feature matrices.

The [Mic-E-Mouse repository](https://github.com/AICPS/Mic-E-Mouse) and [Fakih et al., 2025](https://arxiv.org/abs/2509.13581v2) motivate the question of unintended information in sensor outputs. can u hear me? uses a separately specified simulation with no hardware data. The experiment cannot estimate speech intelligibility, speaker identity, real device exposure or the efficacy of physical countermeasures.

## Benchmark figures

The [Mic-E-Mouse project page](https://sites.google.com/view/mic-e-mouse) presents three relevant figures under **Metrics**, **Intelligibility** and **Frequency Analysis**. Those figures describe the authors' speech experiments. The PNGs below are original plots computed from MS01. The two studies use different signals and endpoints, so their numerical results are not directly comparable.

### 1. Waveform fidelity

![Mean root mean square error by noise condition](figures/noise_error.png)

Each bar averages 840 matched training comparisons against the clean PCM file. The two 10 dB conditions have similar total noise energy by construction. RMSE alone cannot show where that energy falls in frequency.

### 2. Timing information

![Spectrograms of two generated three-burst clips](figures/burst_timing.png)

Both examples have three bursts. The bright regions show their timing and carrier location on a common scale. These plots measure no speech intelligibility. The display covers the lower 1,500 Hz using a 256-sample Hann window and a 64-sample hop.

### 3. Frequency analysis

![Welch power spectra for the same synthetic training examples](figures/frequency.png)

The dominant peaks distinguish the two bands in these examples. Welch averaging summarizes frequency content across time, so burst timing is less visible. Two examples cannot establish held-out classification performance.

Reproduce with `python figures/render.py` after installing the project dependencies. The script checks training WAV hashes, selects the first three-burst training family per band in manifest order and never reads test audio.

## 2. Experimental unit and controls

A family is one independent draw of clean waveform parameters. The unit of analysis is the family, never an STFT frame. The balanced Cartesian product of three counts and two bands has 200 families per cell. A seeded permutation within every cell assigns 140, 30 and 30 families to train, validation and test respectively. The same assignment applies across representations, noise levels and bit depths for a given seed.

| Variable | Primary value | Secondary contrasts |
| --- | --- | --- |
| Seed | 1729 | 1730 and 1731 as independent generator repetitions |
| Input SNR | 10 dB | 0 dB and 20 dB |
| Noise | White Gaussian | Colored Gaussian |
| Quantizer | Signed 12 bit | 6 and 16 bits |
| Representation | Pooled spectral power | 50 ms RMS and global RMS |

Use a separate run for each change. Preserve the primary configuration elsewhere. Changing noise type retrains and evaluates within that condition. This implementation does not evaluate a model trained on white noise against colored noise. A true distribution shift experiment would require frozen training artifacts.

## 3. Signal definition

The [MS01 release](datasets/DATASET.md) includes all four primary and noise-contrast conditions for seed 1729 at 12 bits plus a clean PCM reference per family. Normalize signed WAV samples by 32768. The noisy samples retain the exact quantizer outputs. Clean WAVs carry 16-bit rounding, so regenerate the floating-point references for precise error calculations. A family is counted once across views. Additional seeds and bit depths are proposed sensitivity checks.

For 16,000 samples at 8,000 Hz, let t = n / 8000. Draw frequency f uniformly from 300 to 500 Hz for band 0 or 900 to 1100 Hz for band 1. Phase is uniform over one cycle. For count K, nominal centers are (j + 0.5) × 2 / K seconds with j from 0 to K − 1. Add independent uniform center jitter of ±0.1 s and sample weights from 0.75 to 1.25.

```text
envelope(t) = sum_j weight_j × exp(−((t − center_j) / 0.105)²)
u(t)        = envelope(t) × sin(2πft + phase)
x(t)        = 0.12 × u(t) / RMS(u)
```

Matching RMS reduces a global energy shortcut. It also creates a specific and potentially unrealistic signal population. Count may still correlate with peak amplitude. Inspect clipping by class using the exported manifest.

Generate standard Gaussian noise w or filter it as w[n] + 0.85 × v[n−1] with zero initial state. Scale the realized noise vector v and apply a saturating signed quantizer.

```text
z = x + (v / RMS(v)) × RMS(x) × 10^(−SNR_dB / 20)
L = 2^(bits − 1)
y = clip(round(L × z), −L, L − 1) / L
```

The specified SNR precedes clipping and quantization. Rounding uses NumPy nearest-even behavior. Report the fraction of rounded codes outside the signed range. This model has no mechanical coupling, sampling jitter, channel calibration, room simulation or device transfer function.

Random streams are keyed by master seed and purpose. Stream 0 assigns splits, 1 draws family parameters, 2 draws noise, 3 bootstraps differences and 4 permutes training labels. Streams 1 and 2 also include the family ID. Extra Trees uses the master seed. Record the NumPy version for exact replay.

## 4. Representations and estimators

| View | Extraction | Dimensions |
| --- | --- | ---: |
| spectrum | Hann STFT with 256 samples, 64 sample hop, no padding, one-sided squared magnitude. Divide the ordered frames into 20 nearly equal groups using array_split, average power in each group, then take log10(power + 1e−12). | 2580 |
| bins | RMS per nonoverlapping 400 sample interval | 40 |
| global | RMS across the whole observation | 1 |

All models receive only these derived features. The spectral representation is already a summary. Comparing feature sets of different dimensionality also changes estimator difficulty. Interpret outcomes for the specified features and estimator together.

For each target and view, fit a StandardScaler on training examples followed by logistic regression with an iteration cap of 2,000. Choose C from 0.1, 1 and 10 by minimum validation log loss with the first candidate winning an exact tie. Keep that fitted training model for testing. The validation plot is a hyperparameter sweep, not an epoch trace.

Additional comparisons are a class-prior dummy model, logistic regression trained on shuffled labels at the selected C, and 64 extremely randomized trees. The shuffled control is one diagnostic permutation. It is insufficient for a permutation significance test. Check console convergence warnings before accepting a run. Test labels are used for evaluation only. The software permits repeated inspection, so record any post-test changes as exploratory.

## 5. Primary estimands and uncertainty

Balanced accuracy is the mean class recall. Also report macro F1 and multiclass log loss. Confusion matrix rows index true classes and columns index predictions in ascending label order. Test predictions correspond to manifest rows whose split is test, in manifest order.

For task T define Δ(T) as balanced accuracy for bins minus balanced accuracy for spectrum. Positive Δ(count) favors utility. Negative Δ(band) indicates weaker disclosure for the fitted linear classifier. Balanced chance references are 1/3 and 1/2. A difference of 0.01 is one percentage point.

Each of the six test strata contains 30 families. For each paired test family subtract the two correctness indicators. Draw 30 differences with replacement within each stratum and average across equally weighted strata. Repeat 2,000 times. Report empirical 2.5 and 97.5 percentiles. The equal strata ensure mean correctness differences equal balanced accuracy differences. The implementation depends on the manifest's contiguous joint strata. Preserve that ordering or group explicitly if changing the sampler.

These intervals describe test sampling uncertainty conditional on fitted models. They exclude training variability, model selection and domain uncertainty. Report each seed separately. No multiple-comparison correction is applied. Treat secondary analyses as exploratory. The 180 test families are a feasibility design with no formal power justification.

### Decision rule for review

Before reading the test scores, adopt or revise and date the proposed five percentage point utility tolerance. Mark a representation as promising only when both conditions hold.

1. The lower paired interval bound for Δ(count) exceeds −0.05.
2. The upper paired interval bound for Δ(band) is below zero.

Additionally check whether the spectral baseline predicts band above chance, whether the tree comparison contradicts the linear result and whether controls suggest shortcuts. If these checks are unresolved, classify the evidence as inconclusive. The dashboard leaves interpretation to the researcher. There is no automated privacy certificate. Predictability under these models is neither mutual information nor a differential privacy bound.

## 6. Separate waveform study

The interactive signal lab uses a different generator. It offers a tone, a chirp from 40 Hz, a sampled square wave or a two-burst example. Square waves contain aliased harmonics. The generator amplitude is 0.35 before observation. Display normalization divides both plotted traces by a shared peak and never enters the quality calculation.

Compare observed and filtered arrays against the same synthetic reference x. For each estimate a, compute RMSE = sqrt(mean((x − a)²)) and SNR = 20 log10(RMS(x) / RMSE). The difference between output and input SNR indicates improvement or degradation. A zero denominator is represented by a null SNR and an exact-match flag. Silence has no meaningful reference SNR. No such metrics are attributed to consented audio.

The filter is a fourth-order Butterworth design in second-order sections, applied forward and backward. This noncausal operation squares the magnitude response and can introduce edge artifacts. Bandpass order differs from lowpass order. Score the entire aligned record, including boundaries. The waveform is a 25 ms excerpt near the largest input magnitude. The FFT uses the whole record, a periodic Hann window and coherent gain correction. Each displayed bucket retains a maximum and uses its lower frequency edge. The reported peak uses full resolution.

The output spectrogram uses the first ten seconds at most, a 256 sample periodic Hann window, 75% overlap and no boundary extension. Plot 10 log10 of squared STFT magnitude with a −120 dB numerical floor. Display colors saturate outside −100 to 0 dB. Temporal pooling retains peak power per display bucket. It is a relative magnitude visualization, not a calibrated sound pressure or power spectral density measurement.

## 7. Reproduction and reporting checklist

1. Archive source, resolved dependencies, operating system, warnings, run ID, UTC start time, configuration and split digest. The backend hashes Python module names and bytes. It does not identify the frontend build. Archive the complete source separately.
2. Confirm 1,200 unique IDs and disjoint split membership. Confirm all six strata and check for clipping imbalance. Repeat the same configuration and compare split hashes and predictions before changing conditions.
3. Inspect dummy, shuffled and tree scores. Review validation curves and convergence. Report negative effects, anomalous controls, ties and excluded runs with reasons.
4. Export HTML and JSON. Confirm the report configuration matches the intended run. Recompute confusion matrices from test rows and predictions. Archive original files unchanged.
5. Use **Export scores CSV** to compare the six task and representation combinations in a spreadsheet.

## Reference results

Run `python reproduce.py` from the repository root with the Python dependencies installed. This regenerates [benchmark.json](benchmark.json) without using the app database. The file includes model scores, control scores, confusion matrices, configuration, split digests and package versions. It omits individual predictions and family manifests.

Each row uses white noise at 10 dB and 12-bit quantization. Each seed generates its own 840 training, 180 validation and 180 test families. Values are test balanced accuracy for logistic regression. Differences compare 50 ms RMS with pooled spectra in percentage points. Brackets show 95% paired bootstrap intervals conditional on the fitted models.

| Seed | Count, spectrum | Count, RMS | Band, spectrum | Band, RMS | Count difference | Band difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1729 | 99.44% | 100% | 100% | 50.00% | +0.56 [0.00, 1.67] | −50.00 [−56.67, −42.78] |
| 1730 | 98.89% | 100% | 100% | 54.44% | +1.11 [0.00, 2.78] | −45.56 [−52.22, −37.78] |
| 1731 | 99.44% | 100% | 100% | 55.00% | +0.56 [0.00, 1.67] | −45.00 [−51.67, −37.78] |

Extra Trees also counted every burst correctly with RMS and scored 48.3% to 53.9% on band. Some shuffled-label count controls reached 45% versus 33.3% chance. Investigate those deviations with repeated permutations before drawing stronger conclusions. These experiments measure two generated labels under one noise condition. They establish no guarantee about other classifiers, human speech or real hardware.

## 8. Ethics and data governance

Only synthetic families participate in modeling and saved research reports. The WAV endpoint is for local inspection of material with explicit, current research permission. Use a pseudonymous code, never participant names. Verify authorization, permitted transformations, retention and withdrawal arrangements outside the software. No consent evidence is stored or independently verified. Do not upload recordings containing unconsenting bystanders. Discontinue analysis and clear the view if permission is withdrawn.

## Method references

* [Majumdar (2026), Can U Hear Me? Preprint on ResearchGate](https://www.researchgate.net/publication/419758576_Can_U_Hear_Me_Evaluating_Temporal_Energy_Summaries_for_Event_Utility_and_Carrier-Band_Disclosure_in_Synthetic_Sensor_Signals). Technical report and Protocol CUHM 0.1 summary.
* [Fakih et al. (2025), Invisible Ears at Your Fingertips](https://arxiv.org/abs/2509.13581v2). Motivation and scope distinction.
* [AICPS, Mic-E-Mouse](https://github.com/AICPS/Mic-E-Mouse). Reference experiment organization.
* [SciPy signal processing](https://docs.scipy.org/doc/scipy/reference/signal.html). Numerical routine definitions.
* [Scikit-learn model evaluation](https://scikit-learn.org/stable/modules/model_evaluation.html). Classification metric conventions.
* [Efron and Tibshirani, An Introduction to the Bootstrap](https://doi.org/10.1201/9780429246593). Resampling background.
