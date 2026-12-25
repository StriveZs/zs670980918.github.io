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

# English reading editions retain the original examples and add reproducible checks.
GUIDES[:0]=[
('PyTorch中nn.Linear()理解','pytorch-linear','Machine learning','PyTorch nn.Linear and the shape of its weights',
 'Trace a batch of 140 examples through a layer with 100 inputs and 50 outputs.',
 """<h2>Read the last axis</h2><p>Each output has its own row of weights. With 50 outputs and 100 inputs, the layer stores a 50 by 100 matrix and a bias vector of length 50. For a batch of input rows, PyTorch multiplies the input by the transpose of that matrix and adds the same bias to every row.</p>
<pre><code class="language-python">import torch
layer = torch.nn.Linear(100, 50)
x = torch.randn(140, 100)
y = layer(x)
assert y.shape == (140, 50)
torch.testing.assert_close(y, x @ layer.weight.T + layer.bias)</code></pre>
<h2>Keep the sequence dimension</h2><p>For a 2 by 16 by 100 tensor, the same layer returns 2 by 16 by 50. Each token is projected separately with shared weights. If the multiplication fails, compare the last dimension of the input with the second dimension of the stored weight.</p>"""),
('Whitening 白化和归一化','whitening','Machine learning','Whitening, standardization and min–max scaling',
 'Two features can each have unit variance and still carry almost the same information.',
 """<h2>Start with scale</h2><p>Min–max scaling subtracts the minimum and divides by the range. A new extreme can change every scaled value. For a reproducible experiment, estimate those bounds on the training split and reuse them on the validation split. A new value may then fall outside the unit interval.</p>
<h2>Remove correlation</h2><p>A z-score subtracts the mean and divides by the standard deviation. This gives each nonconstant feature unit variance but leaves its distribution shape and its correlations intact. For PCA whitening, center the training data, rotate into covariance eigenvectors and divide each coordinate by the square root of its eigenvalue.</p>
<h2>Check a nearly redundant feature</h2><p>When two measurements are almost copies, the difference direction has very small variance. Scaling it to unit variance can amplify noise. Drop small eigenvalues or regularize the denominator, then check the covariance of the retained coordinates.</p>"""),
('MVSNet depthfusion配置流程','mvsnet-fusion','Computer vision','From MVSNet depth maps to a fused point cloud',
 'Separate dependency errors in the original depth-fusion workflow from camera and depth alignment errors.',
 """<h2>What the network produces</h2><p>In the original MVSNet workflow the network predicts depth for each reference camera. Fusion takes those separate maps, filters inconsistent pixels and combines surviving observations in a shared frame. A complete set of depth files can still produce a poor point cloud.</p>
<h2>Check the build first</h2><p>The original Linux setup used a compiler, OpenGL development headers and locally installed libraries. A missing <code>GL/gl.h</code> is a compile-time problem. Install the appropriate development headers for the distribution. A library that cannot be found at runtime is a separate loader problem. Check the binary with <code>ldd</code> and inspect the installation prefix before changing system settings.</p>
<h2>Test two cameras</h2><p>Use a small overlapping pair. Back-project a depth pixel into world coordinates, then project it into the other camera. Verify the image scale, the direction of the camera transform and the depth units before loosening a consistency threshold.</p>"""),
('TensorFlow-静态图和PyTorch-动态图区别','autograd','Machine learning','How a PyTorch computation graph follows control flow',
 'Revisit the contrast between TensorFlow graph construction and eager PyTorch with a small branching example.',
 """<h2>Where the graph comes from</h2><p>The original comparison used the TensorFlow 1 graph-and-session model. Operations were described before a session ran them. Modern TensorFlow also supports eager execution. The distinction is easier to see by following which operations a particular input executes.</p>
<pre><code class="language-python">import torch
for value in (-2.0, 2.0):
    x = torch.tensor(value, requires_grad=True)
    y = x.square() if x.item() &gt; 0 else 3 * x
    y.backward()
    print(x.grad.item())</code></pre>
<h2>Read the derivatives</h2><p>The negative input follows a linear branch with derivative 3. The positive input follows the square branch with derivative 4 at 2. The branch decision is outside the differentiable path. Each pass creates a new tensor so the gradients do not accumulate across these examples.</p>"""),
('logistic回归之梯度上升算法','logistic-ascent','Statistics','Gradient ascent for logistic regression',
 'Follow the sign of a single update from predicted probability to fitted coefficient.',
 r"""<h2>Compute a residual</h2><p>For binary labels, pass the linear score through the sigmoid to obtain a probability. Subtract that probability from the observed label. A positive example assigned probability 0.2 contributes a residual of 0.8.</p>
<h2>Update the coefficients</h2><p>Stack observations as rows of X. For the sum of log likelihoods the gradient is $X^T(y-p)$. A batch ascent step adds a positive learning rate times this gradient to the coefficient vector.</p>
<pre><code class="language-python">scores = X @ weights
p = 1 / (1 + np.exp(-scores))
weights += rate * (X.T @ (labels - p))</code></pre>
<p>Keep labels and probabilities the same shape. A column and a flat vector may broadcast into a square array. When minimizing negative log likelihood, reverse the gradient sign and subtract the resulting gradient.</p>"""),
('机器学习之朴素贝叶斯','naive-bayes','Machine learning','Building a binary vocabulary for naive Bayes',
 'Turn tokens into document features and see what the independence assumption buys you.',
 """<h2>Fix the vocabulary</h2><p>Build one vocabulary from the training documents. Assign each word a stable position. A document then becomes a vector recording which words appeared. Repeating a word still sets just one bit in this representation.</p>
<pre><code class="language-python">vocab = ["dog", "park", "food"]
words = set(["dog", "dog", "food"])
features = [int(w in words) for w in vocab]
assert features == [1, 0, 1]</code></pre>
<h2>Score a class</h2><p>Bernoulli naive Bayes treats those bits as conditionally independent given the class. Add the log class prior and a log probability for each observed bit, including absences. With add-one smoothing, a word present in three out of five documents in a class has estimated probability four sevenths. This keeps a previously unseen word in that class from zeroing out the entire score.</p>""")]

GUIDES[:0]=[
('Word Embedding','word-embeddings','Language models','From one-hot vectors to word embeddings',
 'A ten-word vocabulary is enough to see why token IDs are poor measures of similarity.',
 r"""<h2>Ten words, ten coordinates</h2><p>Give each word its own coordinate and set just that coordinate to one. The first two words become $(1,0,\ldots,0)$ and $(0,1,\ldots,0)$. Their dot product is zero. The same holds for any other distinct pair, whether the words are synonyms or completely unrelated.</p>
<h2>Learn a table of features</h2><p>Let a table have ten rows and three columns. Multiplying a one-hot row by this table simply selects one row. That observation lets a program look up the vector by its integer ID without materializing a one-hot vector.</p>
<pre><code class="language-python">import torch
E = torch.randn(10, 3)
one_hot = torch.eye(10)[4]
torch.testing.assert_close(one_hot @ E, E[4])</code></pre>
<h2>Where similarity comes from</h2><p>The table above is random. Its geometry becomes useful only through training. A task that rewards predicting neighboring words can bring vectors with similar contexts closer. Even then, two words that appear in similar sentences can have opposite meanings. Check actual neighbors before interpreting a distance.</p>"""),
('Learning In RNN Part II','recurrent-gradients','Language models','Why gradients fade in recurrent networks',
 'Follow the path from a late loss to an early state and see where an LSTM can help.',
 r"""<h2>A small derivative repeated many times</h2><p>Backpropagation through time multiplies derivatives at successive steps. In a scalar example with a local derivative of 0.8, the contribution after 20 steps is $0.8^{20}$, or roughly 0.012. Change the factor to 1.2 and the product grows to about 38. A full network uses matrices, but the example explains the sensitivity to sequence length.</p>
<h2>Give the state a direct path</h2><p>An LSTM updates its cell state by retaining part of the old state and adding a gated proposal. Along the direct cell path, the derivative is the forget gate value when the gates are held fixed. A gate near one can preserve a signal across many steps.</p>
<h2>Check the other direction</h2><p>Gates do not guarantee small gradients throughout the network. Track gradient norms against sequence length. Clipping can limit an excessively large update, but it cannot restore information that vanished earlier in the sequence.</p>""")]
