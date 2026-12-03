package com.researchgraph.experiment;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Python import names differ from pip package names for some packages (import sklearn, install scikit-learn). */
public final class PackageNames {

    private static final Map<String, String> ALIASES = Map.of(
            "sklearn", "scikit-learn",
            "skimage", "scikit-image",
            "PIL", "pillow",
            "cv2", "opencv-python",
            "yaml", "pyyaml",
            "bs4", "beautifulsoup4",
            "mpl_toolkits", "matplotlib");

    private PackageNames() {
    }

    /** Package for an import such as "sklearn.datasets"; only the top-level module counts. */
    public static String forModule(String module) {
        String top = module.split("\\.")[0];
        return ALIASES.getOrDefault(top, top.toLowerCase(Locale.ROOT).replace('_', '-'));
    }

    /**
     * Packages the imports need, limited to those the runner offers. Anything else is assumed to be the standard
     * library; if it is not, the run fails with a missing-package error and the Debugger takes over.
     */
    public static List<String> needed(Collection<String> imports, Set<String> available) {
        Set<String> needed = new LinkedHashSet<>();
        for (String module : imports) {
            String name = forModule(module);
            if (available.contains(name)) {
                needed.add(name);
            }
        }
        return List.copyOf(needed);
    }
}
