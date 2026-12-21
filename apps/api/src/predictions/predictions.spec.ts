import { runsToBucket, scorePrediction } from '@krikbuzz/config';

describe('Prediction scoring & bucket rules', () => {
  it('maps total over runs to the exact bucket', () => {
    expect(runsToBucket(0)).toBe('0-5');
    expect(runsToBucket(5)).toBe('0-5');
    expect(runsToBucket(6)).toBe('6-10');
    expect(runsToBucket(10)).toBe('6-10');
    expect(runsToBucket(11)).toBe('11+');
    expect(runsToBucket(24)).toBe('11+');
  });

  it('matches the exact scoring matrix (10 exact, 3 adjacent, 0 opposite)', () => {
    expect(scorePrediction('0-5', '0-5')).toBe(10);
    expect(scorePrediction('6-10', '0-5')).toBe(3);
    expect(scorePrediction('11+', '0-5')).toBe(0);

    expect(scorePrediction('0-5', '6-10')).toBe(3);
    expect(scorePrediction('6-10', '6-10')).toBe(10);
    expect(scorePrediction('11+', '6-10')).toBe(3);

    expect(scorePrediction('0-5', '11+')).toBe(0);
    expect(scorePrediction('6-10', '11+')).toBe(3);
    expect(scorePrediction('11+', '11+')).toBe(10);
  });
});
