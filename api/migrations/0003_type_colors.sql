-- Match the in-page icon: bronze (the brand colour) for clickbait, red for misleading.
UPDATE comment_types SET color = '#8a6a42' WHERE code = 'clickbait';
UPDATE comment_types SET color = '#b3261e' WHERE code = 'misleading';
