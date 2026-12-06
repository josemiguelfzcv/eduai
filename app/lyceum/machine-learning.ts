import type { Course } from './courses'

export const machineLearning: Course = {
  id: 'machine-learning',
  subject: 'Computer science',
  title: 'Machine Learning',
  aim: 'Train your first model, test its predictions, and decide when to trust it.',
  image: 'ferry-arrivals',
  accent: '#14604d',
  lessons: [
    {
      title: 'Choose a target',
      idea: 'Start with a decision. What will a person do with the prediction? The target is the outcome you want to predict, measured at a specific time. Each example describes one case for which that outcome can eventually be observed.',
      example:
        'A ferry dispatcher needs to decide at departure whether to warn passengers of a delay. One row represents a trip. A suitable target is whether the boat reaches port more than ten minutes late.',
      analogy:
        'Think of a sealed envelope you open after the trip. The answer inside is the target. The clues on your desk before departure are the inputs.',
      checks: [
        {
          prompt:
            'At departure you want to predict whether a ferry will be over ten minutes late. What should be the target?',
          choices: ['Wind speed at departure', 'Whether arrival is over ten minutes late', 'The name of the route'],
          correct: 1,
          reason: 'The target records the outcome the dispatcher wants to predict for each trip.',
          hint: 'Which value can you check against the warning after the trip ends?',
        },
        {
          prompt:
            'A gardener wants to predict tomorrow’s water use in liters. What should each daily example use as its target?',
          choices: ['Tomorrow’s measured liters', 'Today’s soil type', 'The pump brand'],
          correct: 0,
          reason: 'Tomorrow’s actual use is the outcome that can later be compared with the forecast.',
          hint: 'Imagine scoring the forecast tomorrow evening.',
        },
      ],
    },
    {
      title: 'Features and labels',
      idea: 'A feature is an observation you can use to make a prediction. A label holds the observed outcome in a training example. If the label is continuous, such as minutes of delay, the task is regression. If it names a category, the task is classification.',
      example:
        'For a ferry, wind speed and passenger count can be features. Predicting “late” or “on time” is classification. Predicting 14.5 minutes of delay is regression.',
      analogy:
        'A recipe card has ingredients on the front and a tasting score on the back. When predicting that score for a new recipe, only the front is available.',
      checks: [
        {
          prompt: 'The model predicts the number of minutes a trip will be delayed. What kind of task is this?',
          choices: ['Classification', 'Clustering', 'Regression'],
          correct: 2,
          reason: 'Delay in minutes is a numerical quantity, so this is regression.',
          hint: 'Could 12.5 be a meaningful output?',
        },
        {
          prompt: 'A support tool predicts “billing”, “delivery” or “account” from a message. What is the label?',
          choices: ['The time of day', 'The message text', 'The assigned category'],
          correct: 2,
          reason: 'The category is the output to learn. The text supplies evidence.',
          hint: 'Which value should the model produce?',
        },
      ],
    },
    {
      title: 'Spot a data leak',
      idea: 'A training table may contain information recorded after the prediction should have been made. A model can learn this shortcut and look impressive in a test built from the same flawed table. Check when every feature first becomes available.',
      example:
        'The refund amount for a late ferry is often recorded after arrival. Feeding it into a departure-time predictor quietly hands the model a clue about the future.',
      analogy:
        'A forecast written with tomorrow’s newspaper on the desk is easy to get right. Put yourself back at the exact time the decision was made.',
      checks: [
        {
          prompt: 'Audit the departure-time model. Which column must you remove?',
          choices: ['Scheduled departure', 'Forecast wind available at departure', 'Actual docking timestamp'],
          correct: 2,
          reason: 'The actual docking timestamp becomes available after the prediction and directly reveals delay.',
          hint: 'Stand on the dock at departure. Which value is still in the future?',
        },
        {
          prompt: 'You predict whether an order will be returned when it is placed. Which feature leaks the outcome?',
          choices: ['Quoted shipping fee', 'Refund approval date', 'Item weight'],
          correct: 1,
          reason: 'A refund approval is recorded later and can reveal that a return occurred.',
          hint: 'Which field exists only after a possible return?',
        },
      ],
    },
    {
      title: 'Make a prediction',
      idea: 'A linear model combines measurements with learned weights and adds an intercept. For one feature x, the prediction is w × x + b. The weight gives the change in prediction for a one-unit increase in x.',
      example:
        'A delay estimate is 2 × wind + 3. At wind = 4 units, the estimate is 11 minutes. Increasing wind by one unit adds two predicted minutes in this model.',
      analogy:
        'Think of a taxi fare: a fixed starting charge plus a rate for each mile. The intercept is the starting charge and the weight is the rate.',
      checks: [
        {
          prompt: 'A fitted model predicts delay = 3 × wind + 2. What is its prediction at wind = 4?',
          choices: ['14 minutes', '9 minutes', '24 minutes'],
          correct: 0,
          reason: '3 × 4 + 2 = 14 minutes.',
          hint: 'Multiply by the weight before adding the intercept.',
        },
        {
          prompt: 'A model predicts time = 5 + 2 × stops. How much does one extra stop add to the prediction?',
          choices: ['5 minutes', '2 minutes', '7 minutes'],
          correct: 1,
          reason: 'The coefficient of stops is two minutes per stop.',
          hint: 'Compare the predictions at two stops and three stops.',
        },
      ],
    },
    {
      title: 'Measure the error',
      idea: 'A loss measures how far predictions miss their labels. Mean absolute error, or MAE, averages the size of the misses, so an early prediction cannot cancel a late one. Its units match the target.',
      example:
        'A ferry model misses two arrivals by +2 and −6 minutes. The absolute errors are 2 and 6. The MAE is (2 + 6) ÷ 2 = 4 minutes.',
      analogy:
        'If two darts land on opposite sides of the bullseye, both still missed. Their distances from the center add together.',
      checks: [
        {
          prompt: 'A model misses three trips by −2, +4 and 0 minutes. What is the MAE?',
          choices: ['2/3 of a minute', '2 minutes', '6 minutes'],
          correct: 1,
          reason: 'The absolute errors sum to 6. Divide by 3 trips to get 2 minutes.',
          hint: 'Remove the signs before taking the average.',
        },
        {
          prompt: 'Predictions are 8 and 15 minutes. Actual values are 10 and 11. What is the MAE?',
          choices: ['1 minute', '6 minutes', '3 minutes'],
          correct: 2,
          reason: 'The absolute misses are 2 and 4, averaging 3.',
          hint: 'Calculate one distance for each prediction.',
        },
      ],
    },
    {
      title: 'Take a gradient step',
      idea: 'Training changes weights to lower the loss. The gradient points toward increasing loss. Gradient descent subtracts the learning rate times that gradient. A very large step can jump across the minimum.',
      example: 'Starting at weight 2, with gradient +4 and learning rate 0.1, the new weight is 2 − 0.1 × 4 = 1.6.',
      analogy:
        'On a hillside, the slope tells you which direction rises. To walk downhill, step the other way. The learning rate sets the length of your stride.',
      checks: [
        {
          prompt: 'Your weight is 3, the gradient is +2 and the learning rate is 0.25. Choose the next weight.',
          choices: ['3.5', '1', '2.5'],
          correct: 2,
          reason: '3 − 0.25 × 2 = 2.5.',
          hint: 'Subtract a step of size 0.25 × 2.',
        },
        {
          prompt: 'At weight 1, the gradient is −3 and the rate is 0.1. Where do you move?',
          choices: ['To 1.3', 'To 0.7', 'To −0.3'],
          correct: 0,
          reason: '1 − 0.1 × (−3) = 1.3. A negative gradient makes this update move right.',
          hint: 'Subtracting a negative number increases the weight.',
        },
      ],
    },
    {
      title: 'Split the dataset',
      idea: 'Fit parameters on training data. Use a validation set to choose settings. Keep a separate test set for a final estimate. Match the split to deployment: to forecast later trips, evaluate on later dates.',
      example:
        'Train on January through August, compare models on September, then evaluate the chosen model once on October. This imitates predicting trips after the training period.',
      analogy:
        'Practice problems help you learn, a mock exam helps you adjust, and the final exam provides a fresh assessment.',
      checks: [
        {
          prompt: 'You try five learning rates. Which dataset should decide which rate to use?',
          choices: ['Validation set', 'Final test set', 'Tomorrow’s unlabeled trips'],
          correct: 0,
          reason: 'The validation set lets you tune settings while keeping the final test independent.',
          hint: 'Which set is reserved for model selection?',
        },
        {
          prompt: 'You will predict next month’s trips. Which test split best imitates that use?',
          choices: [
            'Five copies of training trips',
            'Trips from a later held-out month',
            'The rows with the smallest errors',
          ],
          correct: 1,
          reason: 'Later trips expose the model to the direction in time it will face in use.',
          hint: 'At deployment you can learn from the past and predict the future.',
        },
      ],
    },
    {
      title: 'Recognize overfitting',
      idea: 'An overly flexible model can memorize quirks of training examples. Its training error keeps falling while its error on fresh data rises. Compare the two before adding more complexity.',
      example:
        'A deeper tree cuts training MAE from 3 to 1 minute, while validation MAE rises from 4 to 7. The simpler tree predicts the held-out trips more accurately.',
      analogy:
        'Memorizing the answer order on one practice sheet can feel like progress until the questions arrive in a different order.',
      checks: [
        {
          prompt:
            'A larger model lowers training error but raises validation error. What is the clearest explanation to investigate?',
          choices: ['Perfect generalization', 'Overfitting', 'Too few output classes by definition'],
          correct: 1,
          reason: 'The growing gap suggests the extra capacity is fitting training-specific patterns.',
          hint: 'Which dataset measures unfamiliar examples?',
        },
        {
          prompt:
            'Your small tree and large tree predict the same target. The small tree has lower held-out MAE. Which should you prefer on this evidence?',
          choices: [
            'Large, because deeper is always better',
            'Either, ignoring validation',
            'Small, because it generalizes better here',
          ],
          correct: 2,
          reason: 'On the held-out data, the smaller tree has smaller typical misses.',
          hint: 'The goal is performance on future examples.',
        },
      ],
    },
    {
      title: 'Choose a useful metric',
      idea: 'Choose a metric by asking which mistakes matter. Accuracy counts all correct decisions. When a positive event is rare, a model can be accurate while missing every positive. Recall asks what fraction of the actual positives were found.',
      example:
        'Only 5 of 100 ferries arrive very late. Predicting “on time” for every trip gives 95% accuracy and 0% recall for severe delays.',
      analogy:
        'A lost-and-found desk cannot measure its success simply by counting all the days nobody lost a bag. It also needs to count how many lost bags were recovered.',
      checks: [
        {
          prompt:
            'Your priority is catching as many truly delayed ferries as possible. Which measure directly tracks that goal?',
          choices: ['Recall for delayed ferries', 'Overall accuracy', 'Mean passenger count'],
          correct: 0,
          reason: 'Recall divides the delayed ferries caught by all truly delayed ferries.',
          hint: 'Start with all of the actual delays.',
        },
        {
          prompt:
            'Only 2% of trips are canceled. A model always predicts “runs”. What is its recall for cancellations?',
          choices: ['98%', '2%', '0%'],
          correct: 2,
          reason: 'It catches none of the canceled trips.',
          hint: 'How many actual cancellations get an alert?',
        },
      ],
    },
    {
      title: 'Read the confusion matrix',
      idea: 'A confusion matrix separates true and false alerts from missed events and correct negatives. Precision starts with the issued alerts. Recall starts with the actual positive cases.',
      example:
        'Eight warnings are true, two are false, and four late ferries are missed. Precision = 8/10 = 80%. Recall = 8/12, about 67%.',
      analogy:
        'Two people stand in different lines: one checks every sent alert for accuracy, while the other checks every actual delay for a warning.',
      checks: [
        {
          prompt: 'Of 20 issued alerts, 15 are true delays. What is the precision?',
          choices: ['20%', '75%', '15%'],
          correct: 1,
          reason: 'Precision is 15 true alerts divided by all 20 alerts.',
          hint: 'Use all issued alerts as the denominator.',
        },
        {
          prompt: 'Nine actual delays were detected and three were missed. What was recall?',
          choices: ['25%', '33%', '75%'],
          correct: 2,
          reason: '9 ÷ (9 + 3) = 75%.',
          hint: 'First count all actual delays.',
        },
      ],
    },
    {
      title: 'Move the threshold',
      idea: 'A classifier can produce a score and issue an alert when it meets a threshold. Lowering that threshold adds alerts. On the same scored examples it can catch more true cases, and it can also admit more false alarms.',
      example:
        'Scores for three trips are 0.85, 0.60 and 0.35. At 0.70 only the first is flagged. At 0.50 the first and second are flagged. Their actual outcomes determine whether that new alert helped.',
      analogy:
        'A door opens when a score clears a bar. Lowering the bar lets some people in; it cannot turn away someone who already cleared it.',
      checks: [
        {
          prompt: 'Scores are 0.91, 0.61 and 0.44. How many are flagged at a threshold of 0.60 or above?',
          choices: ['One', 'Two', 'Three'],
          correct: 1,
          reason: '0.91 and 0.61 both meet the threshold.',
          hint: 'Compare each score against 0.60.',
        },
        {
          prompt: 'You lower the threshold on the same set of scores. Which statement is guaranteed?',
          choices: [
            'The set of alerts can only stay the same or grow',
            'Precision always rises',
            'False alarms always disappear',
          ],
          correct: 0,
          reason: 'Every previously qualifying score still qualifies. Outcomes decide how precision changes.',
          hint: 'Think about a score that already passed the higher threshold.',
        },
      ],
    },
    {
      title: 'Audit the harbor model',
      idea: 'After launch, compare errors by route and time period. A new schedule can change the relationships the model learned. Inspect recent labeled trips, compare with a simple baseline, and retest any proposed update on separate recent data.',
      example:
        'An overall MAE of 4 minutes hides a 12-minute MAE on a new island route. Check the number of trips and their labels before changing the model. A route-specific failure can matter even when the average looks good.',
      analogy:
        'An average tide height for the whole bay cannot tell you whether one pier is underwater. Look at each pier and collect enough readings.',
      checks: [
        {
          prompt: 'A new route has high error while the fleet average is steady. What should your first audit examine?',
          choices: [
            'Only the fleet average',
            'The training score from last year',
            'Recent labeled trips and their errors on that route',
          ],
          correct: 2,
          reason: 'Route-specific examples reveal how the errors arise and how much evidence supports the pattern.',
          hint: 'Locate the specific examples on which the model fails.',
        },
        {
          prompt:
            'You updated the model using last month’s trips. Which check best supports replacing the current model?',
          choices: [
            'A lower loss on the same training rows',
            'A comparison with the current model on separate recent trips',
            'A larger parameter count',
          ],
          correct: 1,
          reason: 'A fresh comparison measures whether the change helps in the conditions where it will be used.',
          hint: 'Use trips neither system was tuned on for this decision.',
        },
      ],
    },
  ],
}
