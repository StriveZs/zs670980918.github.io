"""English reading editions paired with public posts in the original archive."""
GUIDES = [
('LeetCode No.166','repeating-decimals','Algorithms','Where does a decimal start repeating?',
 'A remainder tells you everything about the next step of long division. Store where you first saw it and the repeating digits fall into place.',
 r"""<h2>Follow the remainder</h2>
<p>Take 1/6. The integer part is zero. Dividing 10 by 6 gives a digit of 1 and a remainder of 4. Next, 40 divided by 6 gives 6 and leaves 4 again. The same remainder will produce the same digit forever. Only the second digit repeats, so write <code>0.1(6)</code>.</p>
<h2>Mark the first visit</h2><p>A map from each remainder to the position of its next digit lets us insert the opening parenthesis exactly once. Record the position before multiplying by ten.</p>
<pre><code class="language-python">def decimal(a, b):
    sign = "-" if a * b &lt; 0 else ""
    a, b = abs(a), abs(b)
    whole, r = divmod(a, b)
    if not r:
        return sign + str(whole)
    digits, seen = [], {}
    while r and r not in seen:
        seen[r] = len(digits)
        digit, r = divmod(r * 10, b)
        digits.append(str(digit))
    if r:
        digits.insert(seen[r], "(")
        digits.append(")")
    return sign + str(whole) + "." + "".join(digits)</code></pre>
<h2>Check the boundaries</h2><p>Try 1/8, −22/7 and 0/5. They give <code>0.125</code>, <code>-3.(142857)</code> and <code>0</code>. The denominator must be nonzero. With a positive denominator b, there are at most b − 1 nonzero remainders, which bounds both time and storage in digit operations.</p>"""),
('LRU缓存机制','lru','Systems','Which page should an LRU cache evict?',
 'Walk through eight reads in a three-slot cache and watch how a single hit changes the next eviction.',
 """<h2>Keep the cold end on the left</h2><p>Read pages 7, 0, 1, 2, 0, 3, 0, 4. The first three requests fill the cache. Page 2 displaces 7 and leaves the order [0, 1, 2]. The next request hits 0, moving it to the right. Now page 1 is the oldest entry.</p>
<h2>Make the order explicit</h2><pre><code class="language-python">from collections import OrderedDict

cache = OrderedDict()
for page in [7, 0, 1, 2, 0, 3, 0, 4]:
    cache[page] = True
    cache.move_to_end(page)
    if len(cache) &gt; 3:
        cache.popitem(last=False)
    print(list(cache))</code></pre>
<h2>When recency fails</h2><p>There are two hits. The final order is [3, 0, 4]. Try cycling through four pages with the same capacity. Every page is evicted just before it is requested again. A working set just above the capacity can turn a useful heuristic into a stream of misses.</p>"""),
('Focal Loss','focal-loss','Machine learning','Why easy examples dominate a detector',
 'Focal loss changes the contribution of each prediction according to how confident the model is in its correct class.',
 r"""<h2>Count the easy negatives</h2><p>In a dense detector, most locations are background. Even small individual losses can dominate a batch when thousands of negatives outnumber a handful of objects.</p>
<h2>Scale cross-entropy</h2><p>Let $p_t$ denote the probability assigned to the correct class. Ignoring class weights, focal loss is</p><p>$$L=-(1-p_t)^\gamma\log(p_t).$$</p>
<p>With $\gamma=2$, a prediction at 0.99 gets a multiplier of 0.0001. At 0.5 the multiplier is 0.25. Before accounting for the different cross-entropies, the second example already has 2,500 times the weight.</p>
<h2>A useful control</h2><p>Set gamma to zero to recover cross-entropy. Keep sampling, class weights and the evaluation split fixed while changing gamma. Compare recall for rare classes and inspect hard examples for annotation errors. A mislabeled example may remain hard throughout training.</p>"""),
('理解无偏估计量','unbiased-estimators','Statistics','Why does sample variance divide by n − 1?',
 'Estimating the center from the same data uses up one degree of freedom. A two-point example makes the effect visible.',
 r"""<h2>Repeat the experiment</h2><p>Draw two independent samples from a distribution that returns 0 or 1 with equal probability. The population mean is 0.5 and the variance is 0.25. The four equally likely samples are 00, 01, 10 and 11.</p>
<h2>Compare two denominators</h2><p>Squared deviations from each sample mean sum to 0, 0.5, 0.5 and 0. Their average is 0.25. Dividing that sum by two would give an expected variance estimate of 0.125. Dividing by one recovers the population variance in expectation.</p>
<p>$$s^2=\frac{1}{n-1}\sum_{i=1}^n(x_i-\bar{x})^2$$</p><h2>What unbiased means</h2><p>The correction applies to independent, identically distributed observations with finite variance and an estimated mean. A single estimate can still be far from the truth. Taking its square root does not generally give an unbiased estimate of the standard deviation.</p>"""),
('高斯模糊(高斯滤波)','gaussian-blur','Computer vision','Gaussian blur in two passes',
 'A small one-dimensional kernel explains both the smoothing effect and a useful computational shortcut.',
 r"""<h2>Start with a row</h2><p>For three intensities [0, 100, 0], take a weighted average with weights [1, 2, 1] divided by four. The center drops to 50. A constant row stays constant because the weights sum to one.</p>
<h2>Apply it vertically</h2><p>Use the same filter on each column. The combined two-dimensional kernel is the outer product of the two vectors.</p><p>$$K=\frac{1}{16}\begin{bmatrix}1&amp;2&amp;1\\2&amp;4&amp;2\\1&amp;2&amp;1\end{bmatrix}$$</p><p>This binomial kernel approximates a Gaussian. A separable filter of width k uses two passes of k weights per pixel in place of a square of k² weights.</p>
<h2>Look at the edges</h2><p>Zero padding turns a uniform white border gray. Reflecting the image preserves a constant field. Compare filters using the same boundary convention and avoid rounding intermediate pixels between passes.</p>"""),
('Non-Maximum Suppression(NMS)','nms','Computer vision','Which detections survive non-maximum suppression?',
 'Overlapping boxes can describe one object or two nearby objects. The threshold controls when the detector treats them as duplicates.',
 """<h2>Sort once, then compare</h2><p>Suppose three boxes for the same class have confidence scores of 0.95, 0.86 and 0.72. Keep the first box. Its intersection over union with the next two boxes is 0.80 and 0.30 respectively.</p>
<h2>Remove duplicates</h2><p>At an IoU threshold of 0.5, the second box is removed and the third survives. Only boxes still in the candidate set get a turn to suppress others.</p><pre><code class="language-python">def nms(boxes, score, iou, threshold=0.5):
    candidates = sorted(boxes, key=score, reverse=True)
    while candidates:
        best = candidates.pop(0)
        yield best
        candidates = [b for b in candidates
                      if iou(best, b) &lt;= threshold]</code></pre>
<h2>Test a crowded scene</h2><p>In a crowd, two people can legitimately produce overlapping boxes. Inspect false negatives at several thresholds. Apply suppression per class unless the labels are mutually exclusive and class-agnostic suppression is a deliberate choice.</p>"""),
('IOU','iou','Computer vision','Measuring overlap with IoU',
 'Two boxes of equal size can have very different overlap. The union gives a scale-independent denominator.',
 r"""<h2>Draw two squares</h2><p>Take a 4 by 4 square and move a copy two units to the right. They share a 2 by 4 rectangle. Each square has area 16, but their combined area is 24 because the common region would otherwise be counted twice.</p>
<p>$$\operatorname{IoU}(A,B)=\frac{|A\cap B|}{|A|+|B|-|A\cap B|}=\frac{8}{24}$$</p>
<h2>Handle the boundaries</h2><p>For continuous coordinates, clamp each intersection dimension to zero before multiplying. Otherwise two negative dimensions could produce a positive overlap for disjoint boxes. Validate box coordinates and define a policy for zero-area predictions.</p><h2>Compare small objects</h2><p>A two-pixel shift is large for a four-pixel object. For a forty-pixel square, the same horizontal shift leaves an IoU of 38/42, about 0.905. Report results across object sizes to expose that difference.</p>"""),
('极大似然估计','maximum-likelihood','Statistics','What does maximum likelihood maximize?',
 'Hold the observations fixed, vary a parameter and compare the probability assigned to the observed data.',
 r"""<h2>A coin with an unknown bias</h2><p>Suppose ten independent tosses yield seven heads. Let p be the probability of heads. For the specific sequence observed, the likelihood is $p^7(1-p)^3$. If we record only the count, a constant combinatorial factor appears and the maximizer stays the same.</p>
<h2>Take logarithms</h2><p>Products of small probabilities can underflow. The logarithm is increasing, so we can maximize a sum instead.</p>
<p>$$\ell(p)=7\log p+3\log(1-p)$$</p><p>Setting the derivative $7/p-3/(1-p)$ to zero gives $p=0.7$. The log likelihood is concave on the open interval. For ten heads the maximum instead lies at the boundary, at one.</p>
<h2>Where a prior enters</h2><p>Likelihood compares parameter values for a fixed sample. A posterior distribution also needs a prior. With a uniform prior the posterior mode agrees with the maximum likelihood estimate here, while the posterior mean is 8/12.</p>""")
]
