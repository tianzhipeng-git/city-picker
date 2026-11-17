"""Daily-only hazard indicators; missing days break runs and never count as dry."""
from datetime import date


def hazards(daily):
    dates = [date.fromisoformat(t) for t in daily['time']]
    if not dates:
        raise ValueError('Empty daily series')
    years = (dates[-1] - dates[0]).days / 365.25 + 1 / 365.25
    result = {}
    for key, values in [('heatwave_days', daily['temperature_2m_max']),
                        ('heavy_rain_days', daily['precipitation_sum']),
                        ('dry_spell_days', daily['precipitation_sum'])]:
        if sum(v is not None for v in values) / len(dates) < .95:
            result[key] = None
            continue
        run = total = longest = 0
        previous = None
        for day, value in zip(dates, values):
            if previous and (day - previous).days != 1:
                if key == 'heatwave_days' and run >= 3:
                    total += run
                run = 0
            previous = day
            if key == 'heavy_rain_days':
                total += value is not None and value >= 50
                continue
            match = value is not None and (value >= 35 if key == 'heatwave_days' else value < 1)
            if match:
                run += 1
                longest = max(longest, run)
            else:
                if key == 'heatwave_days' and run >= 3:
                    total += run
                run = 0
        if key == 'heatwave_days' and run >= 3:
            total += run
        result[key] = longest if key == 'dry_spell_days' else round(total / years, 1)
    return result
