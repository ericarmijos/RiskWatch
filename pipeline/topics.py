"""The risk topics RiskWatch sorts paragraphs into.

Each topic is described in a few plain sentences. A paragraph goes to the topic
whose sentences are closest to it in meaning, or to "Other" if none is close.
"""

TOPICS = {
    "Artificial intelligence": [
        "Our use of artificial intelligence and machine learning, including generative AI, could harm our business.",
        "AI models may produce inaccurate or biased output and face new AI regulation.",
    ],
    "Cybersecurity": [
        "A cyberattack, data breach or ransomware incident could disrupt our systems.",
        "Hackers may gain unauthorized access to our information technology networks and data.",
    ],
    "Privacy": [
        "Laws on privacy and the protection of personal information such as GDPR impose obligations on us.",
    ],
    "Trade and tariffs": [
        "Tariffs, trade restrictions and export controls could increase our costs or limit our sales.",
        "Sanctions and trade tensions between the United States and China may affect us.",
    ],
    "Supply chain": [
        "We depend on suppliers and contract manufacturers, and shortages of components could delay our products.",
        "Raw material prices and supply disruptions could increase our costs.",
    ],
    "Competition": [
        "We face intense competition and competitors may offer better products or lower prices.",
        "If we fail to innovate and introduce new products, customers may choose our competitors.",
    ],
    "Economy": [
        "Adverse economic conditions, inflation and recession could reduce demand for our products.",
        "Changes in consumer spending and general economic conditions affect our results.",
    ],
    "Credit and interest rates": [
        "Changes in interest rates and credit spreads could reduce our net interest income.",
        "Borrowers may default on loans and our allowance for credit losses may be insufficient.",
        "A downgrade of our credit ratings could increase our borrowing costs and limit access to capital markets.",
    ],
    "Bank rules and capital": [
        "Regulatory capital and liquidity requirements for banks could limit dividends and share repurchases.",
        "A resolution plan under the Dodd-Frank Act could affect holders of our securities.",
    ],
    "Regulation": [
        "Changes in government laws and regulations could increase our compliance costs.",
        "We are subject to extensive regulation and failure to comply could result in fines and penalties.",
    ],
    "Lawsuits and investigations": [
        "We are subject to litigation, legal proceedings and government investigations that could result in large damages.",
        "Antitrust claims and class actions could require us to pay substantial amounts.",
    ],
    "Intellectual property": [
        "We may be unable to protect our patents, trademarks and trade secrets.",
        "Third parties may claim that we infringe their intellectual property rights.",
    ],
    "Climate and environment": [
        "Climate change, extreme weather and greenhouse gas rules could affect our operations.",
        "Environmental laws and cleanup obligations could require significant spending.",
    ],
    "Energy and commodity prices": [
        "Our results depend on the price of oil, natural gas and copper.",
        "Nuclear plants, pipelines and electric generating facilities face operating risks.",
    ],
    "Drugs and healthcare": [
        "Clinical trials may fail and regulators may not approve our medicines.",
        "Drug pricing rules, Medicare reimbursement and generic competition could reduce our revenue.",
    ],
    "Global operations": [
        "Operating in many countries exposes us to political instability, war and currency exchange rates.",
    ],
    "People": [
        "We depend on attracting and retaining skilled employees and key executives.",
        "Labor disputes, strikes and union negotiations could disrupt our operations.",
    ],
    "Deals and restructuring": [
        "Acquisitions, divestitures and strategic investments may not deliver the expected benefits.",
        "Goodwill impairment and restructuring charges could hurt our results.",
    ],
    "Tax": [
        "Changes in tax laws or adverse tax audits could increase our effective tax rate.",
    ],
    "Stock and ownership": [
        "The price of our common stock may be volatile and shareholders could lose their investment.",
        "Our charter documents and voting structure may discourage a takeover.",
    ],
    "Reputation and brand": [
        "Damage to our brand or reputation could reduce customer trust.",
        "Product defects, recalls and safety problems could harm our reputation.",
    ],
    "Outages and disasters": [
        "Natural disasters, pandemics, power loss and system outages could interrupt our business.",
    ],
}
OTHER = "Other"
